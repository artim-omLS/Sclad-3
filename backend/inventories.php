<?php

declare(strict_types=1);

class InventoryConflictError extends RuntimeException
{
    public array $conflicts;

    public function __construct(array $conflicts)
    {
        parent::__construct(
            'Остатки изменились. Инвентаризация не сохранена.'
        );

        $this->conflicts = $conflicts;
    }
}

if ($method === 'POST' && $path === '/api/inventories') {
    try {
        $pdo = connectDatabase();
        $sessionUser = currentUser($pdo);
        $userId = (int) $sessionUser['id'];

        session_write_close();

        $data = readJson();

        $warehouseId = $data['warehouse_id'] ?? null;
        $items = $data['items'] ?? null;

        if (
            !is_int($warehouseId) ||
            $warehouseId < 1 ||
            $warehouseId > 2147483647
        ) {
            respond(422, [
                'error' => 'Укажите корректный ID склада.',
            ]);
        }

        if (
            !is_array($items) ||
            !array_is_list($items) ||
            count($items) < 1 ||
            count($items) > 50
        ) {
            respond(422, [
                'error' => 'Укажите от 1 до 50 позиций.',
            ]);
        }

        $checkedItems = [];
        $seenProducts = [];

       foreach ($items as $item) {
    if (!is_array($item)) {
        respond(422, [
            'error' => 'Некорректная позиция.',
        ]);
    }

    $productId = $item['product_id'] ?? null;
    $actual = $item['actual_quantity'] ?? null;

    $initialQuantity = $item['initial_quantity'] ?? null;
    $expectedVersion = $item['expected_version'] ?? null;

    if (
        !is_int($productId) ||
        $productId < 1 ||
        $productId > 2147483647 ||
        !is_int($actual) ||
        $actual < 0 ||
        $actual > 2147483647 ||
        !is_int($initialQuantity) ||
        $initialQuantity < 0 ||
        $initialQuantity > 2147483647 ||
        !is_string($expectedVersion) ||
        !preg_match('/^(0|[1-9][0-9]{0,19})$/D', $expectedVersion) ||
        (
            strlen($expectedVersion) === 20 &&
            strcmp(
                $expectedVersion,
                '18446744073709551615'
            ) > 0
        )
    ) {
        respond(422, [
            'error' => 'Проверьте товар, количества и версию остатка.',
        ]);
    }

    if (isset($seenProducts[$productId])) {
        respond(422, [
            'error' => 'Один товар нельзя указать дважды.',
        ]);
    }

    $seenProducts[$productId] = true;

    $checkedItems[] = [
        'product_id' => $productId,
        'actual_quantity' => $actual,
        'initial_quantity' => $initialQuantity,
        'expected_version' => $expectedVersion,
    ];
}

        usort(
            $checkedItems,
            static fn(array $a, array $b): int =>
                $a['product_id'] <=> $b['product_id']
        );
        $pdo->beginTransaction();

        $userQuery = $pdo->prepare(
            'SELECT users.id, users.is_active, roles.code AS role
             FROM users
             JOIN roles ON roles.id = users.role_id
             WHERE users.id = ?
             FOR UPDATE'
        );
        $userQuery->execute([$userId]);
        $user = $userQuery->fetch();

        if (!$user || (int) $user['is_active'] !== 1) {
            throw new OperationRequestError(
                'Пользователь недоступен.',
                401
            );
        }

        if (!in_array($user['role'], ['admin', 'storekeeper'], true)) {
            throw new OperationRequestError('Недостаточно прав.', 403);
        }

        $warehouseQuery = $pdo->prepare(
            'SELECT id, is_active
             FROM warehouses
             WHERE id = ?
             FOR UPDATE'
        );
        $warehouseQuery->execute([$warehouseId]);
        $warehouse = $warehouseQuery->fetch();

        if (!$warehouse) {
            throw new OperationRequestError('Склад не найден.', 404);
        }

        if ((int) $warehouse['is_active'] !== 1) {
            throw new OperationRequestError('Склад неактивен.', 409);
        }

        if ($user['role'] === 'storekeeper') {
            $accessQuery = $pdo->prepare(
                'SELECT warehouse_id
                 FROM user_warehouses
                 WHERE user_id = ? AND warehouse_id = ?
                 FOR UPDATE'
            );
            $accessQuery->execute([$userId, $warehouseId]);

            if (!$accessQuery->fetch()) {
                throw new OperationRequestError(
                    'Нет доступа к этому складу.',
                    403
                );
            }
        }

        $productQuery = $pdo->prepare(
            'SELECT id, is_active
             FROM products
             WHERE id = ?
             FOR UPDATE'
        );

        $ensureBalance = $pdo->prepare(
            'INSERT INTO stock_balances (warehouse_id, product_id, quantity)
             VALUES (?, ?, 0)
             ON DUPLICATE KEY UPDATE quantity = quantity'
        );

        $balanceQuery = $pdo->prepare(
    'SELECT quantity, CAST(`version` AS CHAR) AS version
     FROM stock_balances
     WHERE warehouse_id = ? AND product_id = ?
     FOR UPDATE'
);

$resultItems = [];
$conflicts = [];

foreach ($checkedItems as $item) {
    $productId = $item['product_id'];

    $productQuery->execute([$productId]);
    $product = $productQuery->fetch();

    if (!$product) {
        throw new OperationRequestError(
            'Товар не найден.',
            404
        );
    }

    if ((int) $product['is_active'] !== 1) {
        throw new OperationRequestError(
            'Товар неактивен.',
            409
        );
    }

    $ensureBalance->execute([
        $warehouseId,
        $productId,
    ]);

    $balanceQuery->execute([
        $warehouseId,
        $productId,
    ]);

    $balance = $balanceQuery->fetch();

    if (!$balance) {
        throw new RuntimeException(
            'Не удалось получить остаток.'
        );
    }

    $bookQuantity = (int) $balance['quantity'];
    $currentVersion = (string) $balance['version'];
    $actualQuantity = $item['actual_quantity'];

    if (
        $item['expected_version'] !== $currentVersion ||
        $item['initial_quantity'] !== $bookQuantity
    ) {
        $conflicts[] = [
            'product_id' => $productId,
            'initial_quantity' => $item['initial_quantity'],
            'current_quantity' => $bookQuantity,
            'actual_quantity' => $actualQuantity,
            'expected_version' => $item['expected_version'],
            'current_version' => $currentVersion,
        ];
    }

    $resultItems[] = [
        'product_id' => $productId,
        'book_quantity' => $bookQuantity,
        'actual_quantity' => $actualQuantity,
        'difference' => $actualQuantity - $bookQuantity,
    ];
}

if ($conflicts) {
    throw new InventoryConflictError($conflicts);
}

        $inventoryQuery = $pdo->prepare(
            "INSERT INTO inventories
                (warehouse_id, created_by, status, confirmed_at)
             VALUES (?, ?, 'confirmed', NOW())"
        );
        $inventoryQuery->execute([$warehouseId, $userId]);

        $inventoryId = (int) $pdo->lastInsertId();

        $itemQuery = $pdo->prepare(
            'INSERT INTO inventory_items
                (inventory_id, product_id, book_quantity, actual_quantity)
             VALUES (?, ?, ?, ?)'
        );

        foreach ($resultItems as $item) {
            $itemQuery->execute([
                $inventoryId,
                $item['product_id'],
                $item['book_quantity'],
                $item['actual_quantity'],
            ]);
        }

        $pdo->commit();

        respond(201, [
            'message' => 'Инвентаризация сохранена.',
            'inventory_id' => $inventoryId,
            'warehouse_id' => $warehouseId,
            'status' => 'confirmed',
            'items' => $resultItems,
        ]);

        } catch (InventoryConflictError $exception) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }

    respond(409, [
        'error' => $exception->getMessage(),
        'conflicts' => $exception->conflicts,
    ]);

    } catch (OperationRequestError $exception) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }

        respond($exception->getCode(), [
            'error' => $exception->getMessage(),
        ]);
    } catch (Throwable $exception) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }

        respond(500, [
            'error' => 'Не удалось сохранить инвентаризацию.',
        ]);
    }
}

$isInventoryRead = $method === 'GET' && preg_match(
    '#^/api/inventories/([1-9][0-9]*)$#',
    $path,
    $inventoryMatches
);

if ($isInventoryRead) {
    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);
        $inventoryId = (int) $inventoryMatches[1];

        if ($user['role'] === 'admin') {
                      $query = $pdo->prepare(
                'SELECT i.id, i.warehouse_id, i.created_by,
                        i.status, i.created_at, i.confirmed_at,
                        s.warehouse_name
                 FROM inventories i
                 JOIN inventory_snapshots s
                     ON s.inventory_id = i.id
                 WHERE i.id = ?'
            );
            $query->execute([$inventoryId]);
        } elseif ($user['role'] === 'storekeeper') {

            $query = $pdo->prepare(
                               'SELECT inventories.id, inventories.warehouse_id,
                        inventories.created_by, inventories.status,
                        inventories.created_at, inventories.confirmed_at,
                        s.warehouse_name
                 FROM inventories
                 JOIN inventory_snapshots s
                     ON s.inventory_id = inventories.id
                 JOIN user_warehouses
                     ON user_warehouses.warehouse_id =
                        inventories.warehouse_id
                 WHERE inventories.id = ?
                   AND user_warehouses.user_id = ?'
            );
            $query->execute([
                $inventoryId,
                (int) $user['id'],
            ]);
        } else {
            respond(403, [
                'error' => 'Недостаточно прав.',
            ]);
        }

        $inventory = $query->fetch();

        if (!$inventory) {
            if ($user['role'] === 'storekeeper') {
                respond(403, [
                    'error' => 'Нет доступа к инвентаризации.',
                ]);
            }

            respond(404, [
                'error' => 'Инвентаризация не найдена.',
            ]);
        }

            $itemsQuery = $pdo->prepare(
            'SELECT inventory_items.product_id,
                    snapshot.sku,
                    snapshot.product_name,
                    snapshot.unit,
                    inventory_items.book_quantity,
                    inventory_items.actual_quantity
             FROM inventory_items
             JOIN inventory_item_snapshots snapshot
                 ON snapshot.inventory_item_id = inventory_items.id
             WHERE inventory_items.inventory_id = ?
             ORDER BY inventory_items.product_id'
        );

        $itemsQuery->execute([$inventoryId]);
        $items = $itemsQuery->fetchAll();

        foreach ($items as &$item) {
            $item['book_quantity'] = (int) $item['book_quantity'];
            $item['actual_quantity'] = (int) $item['actual_quantity'];
            $item['difference'] =
                $item['actual_quantity'] - $item['book_quantity'];
        }
        unset($item);

        respond(200, [
            'inventory' => $inventory,
            'items' => $items,
        ]);
    } catch (PDOException $exception) {
        respond(500, [
            'error' => 'Не удалось получить инвентаризацию.',
        ]);
    }
}