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

        if ($user['role'] === 'admin') {
            $warehouseQuery = $pdo->prepare(
                'SELECT id, name
                 FROM warehouses
                 WHERE id = ?'
            );
            $warehouseQuery->execute([$warehouseId]);

            if (!$warehouseQuery->fetch()) {
                respond(404, [
                    'error' => 'Склад не найден.',
                ]);
            }
        } elseif ($user['role'] === 'storekeeper') {

            $accessQuery = $pdo->prepare(
                'SELECT warehouse_id
                 FROM user_warehouses
                 WHERE user_id = ? AND warehouse_id = ?'
            );
            $accessQuery->execute([
                (int) $user['id'],
                $warehouseId,
            ]);

            if (!$accessQuery->fetch()) {
                respond(403, [
                    'error' => 'Нет доступа к этому складу.',
                ]);
            }
        } else {
            respond(403, [
                'error' => 'Недостаточно прав.',
            ]);
        }

        $query = $pdo->prepare(
            'SELECT
                stock_movements.id AS movement_id,
                stock_movements.created_at,
                operations.id AS operation_id,
                operations.operation_type,
                products.id AS product_id,
                products.sku,
                products.name AS product_name,
                products.unit,
                stock_movements.quantity_change
             FROM stock_movements
             JOIN operation_items
                 ON operation_items.id = stock_movements.operation_item_id
             JOIN operations
                 ON operations.id = operation_items.operation_id
             JOIN products
                 ON products.id = operation_items.product_id
             WHERE stock_movements.warehouse_id = ?
               AND operations.status = ?
             ORDER BY stock_movements.id DESC
             LIMIT 100'
        );

        $query->execute([$warehouseId, 'posted']);

        respond(200, [
            'warehouse_id' => $warehouseId,
            'movements' => $query->fetchAll(),
        ]);
    } catch (PDOException $exception) {
        respond(500, [
            'error' => 'Не удалось получить отчёт по движениям.',
        ]);
    }
}