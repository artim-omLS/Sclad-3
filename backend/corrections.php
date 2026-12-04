<?php

declare(strict_types=1);

$isCorrectionRequest = $method === 'POST' && preg_match(
    '#^/api/operations/([1-9][0-9]*)/reverse$#',
    $path,
    $correctionMatches
);

if ($isCorrectionRequest) {
    try {
        $pdo = connectDatabase();
        $sessionUser = currentUser($pdo);
        $userId = (int) $sessionUser['id'];

        session_write_close();

        $originalId = (int) $correctionMatches[1];

        if ($originalId < 1 || $originalId > 2147483647) {
            respond(422, [
                'error' => 'Некорректный номер операции.',
            ]);
        }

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

        if ($user['role'] !== 'admin') {
            throw new OperationRequestError(
                'Корректировку может выполнять только администратор.',
                403
            );
        }

        $operationQuery = $pdo->prepare(
            'SELECT id, operation_type, status,
                    warehouse_from_id, warehouse_to_id
             FROM operations
             WHERE id = ?
             FOR UPDATE'
        );
        $operationQuery->execute([$originalId]);
        $original = $operationQuery->fetch();

        if (!$original) {
            throw new OperationRequestError('Операция не найдена.', 404);
        }

        if ($original['status'] !== 'posted') {
            throw new OperationRequestError(
                'Можно отменить только проведённую операцию.',
                409
            );
        }

        $type = $original['operation_type'];

        if (!in_array($type, ['receipt', 'write_off', 'transfer'], true)) {
            throw new OperationRequestError(
                'Для этой операции отмена не поддерживается.',
                409
            );
        }

        $existingQuery = $pdo->prepare(
            'SELECT id
             FROM operations
             WHERE correction_of_id = ?
             FOR UPDATE'
        );
        $existingQuery->execute([$originalId]);

        if ($existingQuery->fetch()) {
            throw new OperationRequestError(
                'Эта операция уже была отменена.',
                409
            );
        }

        $fromId = $original['warehouse_from_id'] === null
            ? null
            : (int) $original['warehouse_from_id'];

        $toId = $original['warehouse_to_id'] === null
            ? null
            : (int) $original['warehouse_to_id'];

        if (
            ($type === 'receipt' && ($fromId !== null || $toId === null)) ||
            ($type === 'write_off' && ($fromId === null || $toId !== null)) ||
            ($type === 'transfer' && (
                $fromId === null ||
                $toId === null ||
                $fromId === $toId
            ))
        ) {
            throw new OperationRequestError(
                'Некорректные склады исходной операции.',
                409
            );
        }

        $warehouseIds = [];

        if ($fromId !== null) {
            $warehouseIds[] = $fromId;
        }

        if ($toId !== null) {
            $warehouseIds[] = $toId;
        }

        sort($warehouseIds, SORT_NUMERIC);

        $warehouseQuery = $pdo->prepare(
            'SELECT id, is_active
             FROM warehouses
             WHERE id = ?
             FOR UPDATE'
        );

        foreach ($warehouseIds as $warehouseId) {
            $warehouseQuery->execute([$warehouseId]);
            $warehouse = $warehouseQuery->fetch();

            if (!$warehouse || (int) $warehouse['is_active'] !== 1) {
                throw new OperationRequestError(
                    'Один из складов недоступен.',
                    409
                );
            }
        }

        $itemsQuery = $pdo->prepare(
            'SELECT id, product_id, quantity
             FROM operation_items
             WHERE operation_id = ?
             ORDER BY product_id
             FOR UPDATE'
        );
        $itemsQuery->execute([$originalId]);
        $items = $itemsQuery->fetchAll();

        if (count($items) < 1 || count($items) > 50) {
            throw new OperationRequestError(
                'Некорректные позиции исходной операции.',
                409
            );
        }

        $productQuery = $pdo->prepare(
            'SELECT id, is_active
             FROM products
             WHERE id = ?
             FOR UPDATE'
        );

        foreach ($items as $item) {
            $productQuery->execute([(int) $item['product_id']]);
            $product = $productQuery->fetch();

            if (!$product || (int) $product['is_active'] !== 1) {
                throw new OperationRequestError(
                    'Один из товаров недоступен.',
                    409
                );
            }
        }

        $movementQuery = $pdo->prepare(
            'SELECT warehouse_id, quantity_change
             FROM stock_movements
             WHERE operation_item_id = ?
             ORDER BY warehouse_id
             FOR UPDATE'
        );

        $balanceQuery = $pdo->prepare(
            'SELECT quantity
             FROM stock_balances
             WHERE warehouse_id = ? AND product_id = ?
             FOR UPDATE'
        );

        $plans = [];

        foreach ($items as $item) {
            $productId = (int) $item['product_id'];
            $quantity = (int) $item['quantity'];

            if ($quantity < 1 || $quantity > 2147483647) {
                throw new OperationRequestError(
                    'Некорректное количество в исходной операции.',
                    409
                );
            }

            $expected = [];

            if ($fromId !== null) {
                $expected[$fromId] = -$quantity;
            }

            if ($toId !== null) {
                $expected[$toId] = $quantity;
            }

            $movementQuery->execute([(int) $item['id']]);
            $movements = $movementQuery->fetchAll();

            if (count($movements) !== count($expected)) {
                throw new OperationRequestError(
                    'История исходной операции неполная.',
                    409
                );
            }

            $changes = [];
            $seenWarehouses = [];

            foreach ($movements as $movement) {
                $warehouseId = (int) $movement['warehouse_id'];
                $originalChange = (int) $movement['quantity_change'];

                if (
                    isset($seenWarehouses[$warehouseId]) ||
                    !array_key_exists($warehouseId, $expected) ||
                    $originalChange !== $expected[$warehouseId]
                ) {
                    throw new OperationRequestError(
                        'История исходной операции некорректна.',
                        409
                    );
                }

                $seenWarehouses[$warehouseId] = true;

                $balanceQuery->execute([$warehouseId, $productId]);
                $currentQuantity = $balanceQuery->fetchColumn();

                if ($currentQuantity === false) {
                    throw new OperationRequestError(
                        'Остаток товара не найден.',
                        409
                    );
                }

                $reverseChange = -$originalChange;
                $newQuantity = (int) $currentQuantity + $reverseChange;

                if ($newQuantity < 0) {
                    throw new OperationRequestError(
                        'Недостаточно товара для отмены операции.',
                        409
                    );
                }

                if ($newQuantity > 2147483647) {
                    throw new OperationRequestError(
                        'Превышен допустимый остаток товара.',
                        409
                    );
                }

                $changes[] = [
                    'warehouse_id' => $warehouseId,
                    'quantity_change' => $reverseChange,
                    'new_quantity' => $newQuantity,
                ];
            }

            $plans[] = [
                'product_id' => $productId,
                'quantity' => $quantity,
                'changes' => $changes,
            ];
        }

              $insertOperation = $pdo->prepare(
            "INSERT INTO operations
                (operation_type, status, warehouse_from_id,
                 warehouse_to_id, created_by, correction_of_id,
                 comment, posted_at)
             VALUES ('adjustment', 'draft', ?, ?, ?, ?, ?, NULL)"
        );

        $insertOperation->execute([
            $toId,
            $fromId,
            $userId,
            $originalId,
            'Полная отмена операции № ' . $originalId,
        ]);

        $correctionId = (int) $pdo->lastInsertId();

        $insertItem = $pdo->prepare(
            'INSERT INTO operation_items
                (operation_id, product_id, quantity)
             VALUES (?, ?, ?)'
        );

        $updateBalance = $pdo->prepare(
            'UPDATE stock_balances
             SET quantity = ?
             WHERE warehouse_id = ? AND product_id = ?'
        );

        $insertMovement = $pdo->prepare(
            'INSERT INTO stock_movements
                (operation_item_id, warehouse_id, quantity_change)
             VALUES (?, ?, ?)'
        );

        foreach ($plans as $plan) {
            $insertItem->execute([
                $correctionId,
                $plan['product_id'],
                $plan['quantity'],
            ]);

            $newItemId = (int) $pdo->lastInsertId();

            foreach ($plan['changes'] as $change) {
                $updateBalance->execute([
                    $change['new_quantity'],
                    $change['warehouse_id'],
                    $plan['product_id'],
                ]);

                $insertMovement->execute([
                    $newItemId,
                    $change['warehouse_id'],
                    $change['quantity_change'],
                ]);
            }
        }

               $postCorrection = $pdo->prepare(
            "UPDATE operations
             SET status = 'posted', posted_at = NOW()
             WHERE id = ? AND status = 'draft'"
        );
        $postCorrection->execute([$correctionId]);

        $pdo->commit();

        respond(201, [
            'message' => 'Корректировка проведена.',
            'correction_id' => $correctionId,
            'correction_of_id' => $originalId,
        ]);
    } catch (OperationRequestError $exception) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }

        respond($exception->getCode(), [
            'error' => $exception->getMessage(),
        ]);
    } catch (PDOException $exception) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }

        if ((int) ($exception->errorInfo[1] ?? 0) === 1062) {
            respond(409, [
                'error' => 'Корректировка уже существует или конфликтует с данными.',
            ]);
        }

        respond(500, [
            'error' => 'Не удалось провести корректировку.',
        ]);
    } catch (Throwable $exception) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }

        respond(500, [
            'error' => 'Не удалось провести корректировку.',
        ]);
    }
}