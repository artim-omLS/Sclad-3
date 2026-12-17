<?php

declare(strict_types=1);

if ($method === 'GET' && $path === '/api/admin/journal') {
    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);

        if ($user['role'] !== 'admin') {
            respond(403, [
                'error' => 'Доступ только для администратора.',
            ]);
        }

        $offsetText = $_GET['offset'] ?? '0';

        if (
            !is_string($offsetText) ||
            !preg_match('/^(0|[1-9][0-9]{0,9})$/D', $offsetText) ||
            (float) $offsetText > 2147483547
        ) {
            respond(422, [
                'error' => 'Некорректный номер страницы.',
            ]);
        }

        $offset = (int) $offsetText;

        $query = $pdo->prepare(
            "SELECT event_kind, event_id, event_time,
                    operation_type, user_name, warehouse_name
             FROM (
                 SELECT
                     'operation' AS event_kind,
                     o.id AS event_id,
                     o.posted_at AS event_time,
                     o.operation_type,
                     u.full_name AS user_name,
                     NULL AS warehouse_name
                 FROM operations o
                 JOIN users u ON u.id = o.created_by
                 WHERE o.status = 'posted'

                 UNION ALL

                 SELECT
                     'inventory' AS event_kind,
                     i.id AS event_id,
                     i.confirmed_at AS event_time,
                     NULL AS operation_type,
                     u.full_name AS user_name,
                                         s.warehouse_name
                 FROM inventories i
                 JOIN users u ON u.id = i.created_by
                 JOIN inventory_snapshots s ON s.inventory_id = i.id
                 WHERE i.status = 'confirmed'
             ) AS journal_rows
             ORDER BY event_time DESC, event_kind DESC, event_id DESC
             LIMIT 101 OFFSET ?"
        );

        $query->bindValue(1, $offset, PDO::PARAM_INT);
        $query->execute();

        $events = $query->fetchAll();
        $hasMore = count($events) > 100;

        if ($hasMore) {
            array_pop($events);
        }

        respond(200, [
            'events' => $events,
            'has_more' => $hasMore,
            'next_offset' => $hasMore
                ? $offset + count($events)
                : null,
        ]);
    } catch (PDOException $exception) {
        respond(500, [
            'error' => 'Не удалось загрузить журнал.',
        ]);
    }
}