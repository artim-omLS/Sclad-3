<?php

declare(strict_types=1);

$isOperationRead = $method === 'GET' && preg_match(
    '#^/api/operations/([1-9][0-9]*)$#',
    $path,
    $operationReadMatches
);

if ($isOperationRead) {
    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);
        $id = (int) $operationReadMatches[1];

        if ($id < 1 || $id > 2147483647) {
            respond(404, [
                'error' => 'Операция не найдена.',
            ]);
        }

        if (!in_array($user['role'], ['admin', 'storekeeper'], true)) {
            respond(403, [
                'error' => 'Недостаточно прав.',
            ]);
        }

        $query = $pdo->prepare(
            "SELECT o.id, o.operation_type, o.status,
                    o.warehouse_from_id, o.warehouse_to_id,
                    wf.name AS warehouse_from_name,
                    wt.name AS warehouse_to_name,
                    o.created_at, o.posted_at, o.comment,
                    o.correction_of_id,
                    u.full_name AS created_by_name
             FROM operations o
             JOIN users u ON u.id = o.created_by
             LEFT JOIN warehouses wf
                 ON wf.id = o.warehouse_from_id
             LEFT JOIN warehouses wt
                 ON wt.id = o.warehouse_to_id
             WHERE o.id = ? AND o.status = 'posted'"
        );

        $query->execute([$id]);
        $operation = $query->fetch();

        if (!$operation) {
            respond(404, [
                'error' => 'Операция не найдена.',
            ]);
        }

        if ($user['role'] === 'storekeeper') {
            $warehouseIds = array_values(
                array_unique(
                    array_filter(
                        [
                            $operation['warehouse_from_id'] === null
                                ? null
                                : (int) $operation['warehouse_from_id'],

                            $operation['warehouse_to_id'] === null
                                ? null
                                : (int) $operation['warehouse_to_id'],
                        ],
                        static fn($warehouseId) => $warehouseId !== null
                    )
                )
            );

            if (!$warehouseIds) {
                respond(403, [
                    'error' => 'Нет доступа к операции.',
                ]);
            }

            $access = $pdo->prepare(
                'SELECT 1
                 FROM user_warehouses
                 WHERE user_id = ? AND warehouse_id = ?'
            );

            foreach ($warehouseIds as $warehouseId) {
                $access->execute([
                    (int) $user['id'],
                    $warehouseId,
                ]);

                if (!$access->fetchColumn()) {
                    respond(403, [
                        'error' => 'Нет доступа ко всем складам операции.',
                    ]);
                }
            }
        }

        $items = $pdo->prepare(
            'SELECT p.id AS product_id,
                    p.sku,
                    p.name,
                    p.unit,
                    oi.quantity
             FROM operation_items oi
             JOIN products p ON p.id = oi.product_id
             WHERE oi.operation_id = ?
             ORDER BY oi.id'
        );

        $items->execute([$id]);

        respond(200, [
            'operation' => $operation,
            'items' => $items->fetchAll(),
        ]);
    } catch (PDOException $exception) {
        respond(500, [
            'error' => 'Не удалось загрузить операцию.',
        ]);
    }
}