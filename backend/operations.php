<?php

declare(strict_types=1);


class OperationRequestError extends RuntimeException
{
}

if ($method === 'POST' && $path === '/api/operations') {
    try {
        $pdo = connectDatabase();

        $sessionUser = currentUser($pdo);
        $userId = (int) $sessionUser['id'];

        session_write_close();

        $data = readJson();

$requestKey = $_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? '';

if (
    !is_string($requestKey) ||
    !preg_match('/\A[0-9a-f]{32}\z/D', $requestKey)
) {
    respond(400, [
        'error' => 'Укажите корректный Idempotency-Key.',
    ]);
}

$canonicalize = static function ($value) use (&$canonicalize) {
    if (!is_array($value)) {
        return $value;
    }

    if (!array_is_list($value)) {
        ksort($value, SORT_STRING);
    }

    foreach ($value as $key => $item) {
        $value[$key] = $canonicalize($item);
    }

    return $value;
};

$requestHash = hash(
    'sha256',
    json_encode(
        $canonicalize($data),
        JSON_UNESCAPED_UNICODE |
        JSON_UNESCAPED_SLASHES |
        JSON_PRESERVE_ZERO_FRACTION |
        JSON_THROW_ON_ERROR
    )
);

$reserve = $pdo->prepare(
    'INSERT INTO operation_requests
        (request_key, user_id, request_hash)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE request_key = request_key'
);

$reserve->execute([
    $requestKey,
    $userId,
    $requestHash,
]);

$pdo->beginTransaction();

$requestQuery = $pdo->prepare(
    'SELECT user_id, request_hash, operation_id,
            response_status, response_json
     FROM operation_requests
     WHERE request_key = ?
     FOR UPDATE'
);

$requestQuery->execute([$requestKey]);
$storedRequest = $requestQuery->fetch();

if (
    !$storedRequest ||
    (int) $storedRequest['user_id'] !== $userId ||
    !hash_equals($storedRequest['request_hash'], $requestHash)
) {
    $pdo->rollBack();

    respond(409, [
        'error' => 'Ключ уже использован для другого запроса.',
    ]);
}

        $type = $data['operation_type'] ?? null;
        $fromId = $data['warehouse_from_id'] ?? null;
        $toId = $data['warehouse_to_id'] ?? null;
        $items = $data['items'] ?? null;

        $validId = static function ($value): bool {
            return is_int($value)
                && $value > 0
                && $value <= 2147483647;
        };

        if (!in_array($type, ['receipt', 'write_off', 'transfer'], true)) {
            respond(422, [
                'error' => 'Неизвестный тип операции.',
            ]);
        }

        if (
            $type === 'receipt' &&
            ($fromId !== null || !$validId($toId))
        ) {
            respond(422, [
                'error' => 'Для поступления укажите только склад назначения.',
            ]);
        }

        if (
            $type === 'write_off' &&
            (!$validId($fromId) || $toId !== null)
        ) {
            respond(422, [
                'error' => 'Для списания укажите только склад отправления.',
            ]);
        }

        if (
            $type === 'transfer' &&
            (
                !$validId($fromId) ||
                !$validId($toId) ||
                $fromId === $toId
            )
        ) {
            respond(422, [
                'error' => 'Для перемещения укажите два разных склада.',
            ]);
        }

        if (
            !is_array($items) ||
            !array_is_list($items) ||
            count($items) < 1 ||
            count($items) > 50
        ) {
            respond(422, [
                'error' => 'Укажите от 1 до 50 позиций товара.',
            ]);
        }

        $checkedItems = [];
        $seenProducts = [];

        foreach ($items as $item) {
            if (!is_array($item)) {
                respond(422, [
                    'error' => 'Некорректная позиция товара.',
                ]);
            }

            $productId = $item['product_id'] ?? null;
            $quantity = $item['quantity'] ?? null;

            if (
                !$validId($productId) ||
                !is_int($quantity) ||
                $quantity < 1 ||
                $quantity > 2147483647
            ) {
                respond(422, [
                    'error' => 'Укажите ID товара и положительное целое количество.',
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
                'quantity' => $quantity,
            ];
        }

        usort(
            $checkedItems,
            static fn(array $a, array $b): int =>
                $a['product_id'] <=> $b['product_id']
        );

        $warehouseIds = [];

        if ($fromId !== null) {
            $warehouseIds[] = $fromId;
        }

        if ($toId !== null) {
            $warehouseIds[] = $toId;
        }

     sort($warehouseIds, SORT_NUMERIC);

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
            throw new OperationRequestError(
                'Недостаточно прав.',
                403
            );
        }

if ($storedRequest['response_status'] !== null) {

    if (
        (int) $storedRequest['response_status'] === 409 &&
        $storedRequest['operation_id'] === null
    ) {
        $pdo->commit();

        respond(409, [
            'error' => 'Результат старого запроса неизвестен. Проверьте историю операций.',
        ]);
    }

    if ($user['role'] === 'storekeeper') {
        $replayAccess = $pdo->prepare(
            'SELECT 1
             FROM user_warehouses
             WHERE user_id = ? AND warehouse_id = ?
             FOR UPDATE'
        );

        foreach ($warehouseIds as $warehouseId) {
            $replayAccess->execute([
                $userId,
                $warehouseId,
            ]);

            if (!$replayAccess->fetchColumn()) {
                throw new OperationRequestError(
                    'Нет доступа к одному из складов.',
                    403
                );
            }
        }
    }

    $responseData = json_decode(
        (string) $storedRequest['response_json'],
        true,
        512,
        JSON_THROW_ON_ERROR
    );

    if (
        !is_array($responseData) ||
        (int) $storedRequest['response_status'] !== 201 ||
        (int) $storedRequest['operation_id'] < 1
    ) {
        throw new RuntimeException(
            'Сохранённый результат повреждён.'
        );
    }

    $pdo->commit();

    respond(201, $responseData);
}

        $warehouseQuery = $pdo->prepare(
            'SELECT id, is_active
             FROM warehouses
             WHERE id = ?
             FOR UPDATE'
        );

        $accessQuery = $pdo->prepare(
            'SELECT warehouse_id
             FROM user_warehouses
             WHERE user_id = ? AND warehouse_id = ?
             FOR UPDATE'
        );

        foreach ($warehouseIds as $warehouseId) {
            $warehouseQuery->execute([$warehouseId]);
            $warehouse = $warehouseQuery->fetch();

            if (!$warehouse) {
                throw new OperationRequestError(
                    'Склад не найден.',
                    404
                );
            }

            if ((int) $warehouse['is_active'] !== 1) {
                throw new OperationRequestError(
                    'Склад неактивен.',
                    409
                );
            }

            if ($user['role'] === 'storekeeper') {
                $accessQuery->execute([$userId, $warehouseId]);

                if (!$accessQuery->fetch()) {
                    throw new OperationRequestError(
                        'Нет доступа к одному из складов.',
                        403
                    );
                }
            }
        }

        $productQuery = $pdo->prepare(
            'SELECT id, is_active
             FROM products
             WHERE id = ?
             FOR UPDATE'
        );

        foreach ($checkedItems as $item) {
            $productQuery->execute([$item['product_id']]);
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
        }

        $ensureBalance = $pdo->prepare(
            'INSERT INTO stock_balances (warehouse_id, product_id, quantity)
             VALUES (?, ?, 0)
             ON DUPLICATE KEY UPDATE quantity = quantity'
        );

        $balanceQuery = $pdo->prepare(
            'SELECT quantity
             FROM stock_balances
             WHERE warehouse_id = ? AND product_id = ?
             FOR UPDATE'
        );

        $balances = [];

        foreach ($checkedItems as $item) {
            foreach ($warehouseIds as $warehouseId) {
                $productId = $item['product_id'];

                $ensureBalance->execute([$warehouseId, $productId]);
                $balanceQuery->execute([$warehouseId, $productId]);

                $quantity = $balanceQuery->fetchColumn();

                if ($quantity === false) {
                    throw new RuntimeException(
                        'Не удалось получить остаток.'
                    );
                }

                $key = $warehouseId . ':' . $productId;
                $balances[$key] = (int) $quantity;
            }
        }

        $plans = [];

        foreach ($checkedItems as $item) {
            $productId = $item['product_id'];
            $quantity = $item['quantity'];
            $changes = [];

            if ($fromId !== null) {
                $changes[] = [
                    'warehouse_id' => $fromId,
                    'change' => -$quantity,
                ];
            }

            if ($toId !== null) {
                $changes[] = [
                    'warehouse_id' => $toId,
                    'change' => $quantity,
                ];
            }

            foreach ($changes as &$change) {
                $key = $change['warehouse_id'] . ':' . $productId;
                $newQuantity = $balances[$key] + $change['change'];

                if ($newQuantity < 0) {
                    throw new OperationRequestError(
                        'Недостаточно товара на складе.',
                        409
                    );
                }

                if ($newQuantity > 2147483647) {
                    throw new OperationRequestError(
                        'Превышен допустимый остаток товара.',
                        409
                    );
                }

                $change['new_quantity'] = $newQuantity;
            }
            unset($change);

            $plans[] = [
                'product_id' => $productId,
                'quantity' => $quantity,
                'changes' => $changes,
            ];
        }

              $operationQuery = $pdo->prepare(
            "INSERT INTO operations
                (operation_type, status, warehouse_from_id,
                 warehouse_to_id, created_by, posted_at)
             VALUES (?, 'draft', ?, ?, ?, NULL)"
        );

        $operationQuery->execute([
            $type,
            $fromId,
            $toId,
            $userId,
        ]);

        $operationId = (int) $pdo->lastInsertId();

        $itemQuery = $pdo->prepare(
            'INSERT INTO operation_items (operation_id, product_id, quantity)
             VALUES (?, ?, ?)'
        );

        $updateBalance = $pdo->prepare(
            'UPDATE stock_balances
             SET quantity = ?
             WHERE warehouse_id = ? AND product_id = ?'
        );

        $movementQuery = $pdo->prepare(
            'INSERT INTO stock_movements
                (operation_item_id, warehouse_id, quantity_change)
             VALUES (?, ?, ?)'
        );

        foreach ($plans as $plan) {
            $itemQuery->execute([
                $operationId,
                $plan['product_id'],
                $plan['quantity'],
            ]);

            $itemId = (int) $pdo->lastInsertId();

            foreach ($plan['changes'] as $change) {
                $updateBalance->execute([
                    $change['new_quantity'],
                    $change['warehouse_id'],
                    $plan['product_id'],
                ]);

                $movementQuery->execute([
                    $itemId,
                    $change['warehouse_id'],
                    $change['change'],
                ]);
            }
        }

               $postOperation = $pdo->prepare(
            "UPDATE operations
             SET status = 'posted', posted_at = NOW()
             WHERE id = ? AND status = 'draft'"
        );
        $postOperation->execute([$operationId]);

    $result = [
    'message' => 'Операция проведена.',
    'operation_id' => $operationId,
    'operation_type' => $type,
];

$saveRequest = $pdo->prepare(
    'UPDATE operation_requests
     SET operation_id = ?,
         response_status = 201,
         response_json = ?,
         completed_at = NOW()
     WHERE request_key = ?'
);

$saveRequest->execute([
    $operationId,
    json_encode(
        $result,
        JSON_UNESCAPED_UNICODE |
        JSON_UNESCAPED_SLASHES |
        JSON_THROW_ON_ERROR
    ),
    $requestKey,
]);

$pdo->commit();

respond(201, $result);
$saveRequest = $pdo->prepare(
    'UPDATE operation_requests
     SET operation_id = ?,
         response_status = 201,
         response_json = ?,
         completed_at = NOW()
     WHERE request_key = ?'
);

$saveRequest->execute([
    $operationId,
    json_encode(
        $result,
        JSON_UNESCAPED_UNICODE |
        JSON_UNESCAPED_SLASHES |
        JSON_THROW_ON_ERROR
    ),
    $requestKey,
]);

$pdo->commit();

respond(201, $result);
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
            'error' => 'Не удалось провести операцию.',
        ]);
    }
}