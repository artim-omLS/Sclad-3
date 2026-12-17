<?php

declare(strict_types=1);

$isMovementReport = $method === 'GET' && preg_match(
    '#^/api/warehouses/([1-9][0-9]*)/movements$#',
    $path,
    $movementMatches
);

if ($isMovementReport) {
    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);

        $warehouseId = (int) $movementMatches[1];
        $before = $_GET['before_id'] ?? null;

        if ($warehouseId < 1 || $warehouseId > 2147483647) {
            respond(404, [
                'error' => 'Склад не найден.',
            ]);
        }

        if (
            $before !== null &&
            (
                !is_string($before) ||
                !preg_match('/^[1-9][0-9]{0,19}$/D', $before) ||
                (
                    strlen($before) === 20 &&
                    strcmp($before, '18446744073709551615') > 0
                )
            )
        ) {
            respond(422, [
                'error' => 'Некорректный указатель истории.',
            ]);
        }

        if ($user['role'] === 'admin') {
            $query = $pdo->prepare(
                'SELECT id FROM warehouses WHERE id = ?'
            );

            $query->execute([$warehouseId]);

            if (!$query->fetch()) {
                respond(404, [
                    'error' => 'Склад не найден.',
                ]);
            }
        } elseif ($user['role'] === 'storekeeper') {
            $query = $pdo->prepare(
                'SELECT warehouse_id
                 FROM user_warehouses
                 WHERE user_id = ? AND warehouse_id = ?'
            );

            $query->execute([
                (int) $user['id'],
                $warehouseId,
            ]);

            if (!$query->fetch()) {
                respond(403, [
                    'error' => 'Нет доступа к этому складу.',
                ]);
            }
        } else {
            respond(403, [
                'error' => 'Недостаточно прав.',
            ]);
        }

        $sql = 'SELECT
                    stock_movements.id AS movement_id,
                    stock_movements.created_at,
                    operations.id AS operation_id,
                    operations.operation_type,
                                       operation_items.product_id AS product_id,
                    item_snapshot.sku,
                    item_snapshot.product_name,
                    item_snapshot.unit,
                    stock_movements.quantity_change
                FROM stock_movements
                JOIN operation_items
                    ON operation_items.id =
                       stock_movements.operation_item_id
                JOIN operations
                    ON operations.id =
                       operation_items.operation_id
                JOIN operation_item_snapshots AS item_snapshot
                    ON item_snapshot.operation_item_id = operation_items.id
                WHERE stock_movements.warehouse_id = ?
                  AND operations.status = ?';

        $parameters = [$warehouseId, 'posted'];

        if ($before !== null) {
            $sql .=
                ' AND stock_movements.id < CAST(? AS UNSIGNED)';

            $parameters[] = $before;
        }

        $sql .= ' ORDER BY stock_movements.id DESC LIMIT 101';

        $query = $pdo->prepare($sql);
        $query->execute($parameters);

        $movements = $query->fetchAll();
        $hasMore = count($movements) > 100;

        if ($hasMore) {
            array_pop($movements);
        }

        $next = $hasMore
            ? (string) $movements[count($movements) - 1]['movement_id']
            : null;

        respond(200, [
            'warehouse_id' => $warehouseId,
            'movements' => $movements,
            'has_more' => $hasMore,
            'next_before_id' => $next,
        ]);
    } catch (PDOException $exception) {
        respond(500, [
            'error' => 'Не удалось получить отчёт по движениям.',
        ]);
    }
}