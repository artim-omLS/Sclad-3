<?php

declare(strict_types=1);

if ($method === 'GET' && $path === '/api/reports/history') {
    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);

        if (!in_array($user['role'], ['admin', 'storekeeper'], true)) {
            respond(403, [
                'error' => 'Недостаточно прав.',
            ]);
        }

        $asOf = $_GET['at'] ?? null;
        $format = $_GET['format'] ?? 'json';
        $warehouse = $_GET['warehouse_id'] ?? '';
        $product = $_GET['product_id'] ?? '';

        if (
            !is_string($asOf) ||
            !preg_match(
                '/^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/D',
                $asOf
            )
        ) {
            respond(422, [
                'error' => 'Укажите дату и время в формате ГГГГ-ММ-ДД ЧЧ:ММ:СС.',
            ]);
        }

        $date = DateTimeImmutable::createFromFormat(
            '!Y-m-d H:i:s',
            $asOf
        );

        if (!$date || $date->format('Y-m-d H:i:s') !== $asOf) {
            respond(422, [
                'error' => 'Указаны некорректные дата и время.',
            ]);
        }

        if (
            !is_string($format) ||
            !in_array($format, ['json', 'csv'], true)
        ) {
            respond(422, [
                'error' => 'Неизвестный формат отчёта.',
            ]);
        }

        foreach ([$warehouse, $product] as $value) {
            if (
                !is_string($value) ||
                (
                    $value !== '' &&
                    (
                        !preg_match('/^[1-9][0-9]{0,9}$/D', $value) ||
                        (float) $value > 2147483647
                    )
                )
            ) {
                respond(422, [
                    'error' => 'Некорректный фильтр склада или товара.',
                ]);
            }
        }

        $now = $pdo->query('SELECT NOW()')->fetchColumn();

        if ($asOf > $now) {
            respond(422, [
                'error' => 'Дата отчёта не должна быть в будущем по времени сервера базы данных.',
            ]);
        }

        if ($warehouse !== '') {
            if ($user['role'] === 'admin') {
                $check = $pdo->prepare(
                    'SELECT id FROM warehouses WHERE id = ?'
                );

                $check->execute([(int) $warehouse]);

                if (!$check->fetch()) {
                    respond(404, [
                        'error' => 'Склад не найден.',
                    ]);
                }
            } else {
                $check = $pdo->prepare(
                    'SELECT warehouse_id
                     FROM user_warehouses
                     WHERE user_id = ? AND warehouse_id = ?'
                );

                $check->execute([
                    (int) $user['id'],
                    (int) $warehouse,
                ]);

                if (!$check->fetch()) {
                    respond(403, [
                        'error' => 'Нет доступа к этому складу.',
                    ]);
                }
            }
        }

        if ($product !== '') {
            $check = $pdo->prepare(
                'SELECT id FROM products WHERE id = ?'
            );

            $check->execute([(int) $product]);

            if (!$check->fetch()) {
                respond(404, [
                    'error' => 'Товар не найден.',
                ]);
            }
        }

        $sql = "SELECT
                    w.id AS warehouse_id,
                    w.name AS warehouse_name,
                    p.id AS product_id,
                    p.sku,
                    p.name AS product_name,
                    p.unit,

                    SUM(
                        CASE
                            WHEN o.operation_type = 'receipt'
                            THEN m.quantity_change
                            ELSE 0
                        END
                    ) AS receipts,

                    -SUM(
                        CASE
                            WHEN o.operation_type = 'write_off'
                            THEN m.quantity_change
                            ELSE 0
                        END
                    ) AS write_offs,

                    SUM(
                        CASE
                            WHEN o.operation_type = 'transfer'
                                 AND m.quantity_change > 0
                            THEN m.quantity_change
                            ELSE 0
                        END
                    ) AS transfer_in,

                    -SUM(
                        CASE
                            WHEN o.operation_type = 'transfer'
                                 AND m.quantity_change < 0
                            THEN m.quantity_change
                            ELSE 0
                        END
                    ) AS transfer_out,

                    SUM(
                        CASE
                            WHEN o.operation_type = 'adjustment'
                            THEN m.quantity_change
                            ELSE 0
                        END
                    ) AS adjustments,

                    SUM(m.quantity_change) AS balance

                FROM stock_movements m
                JOIN operation_items oi
                    ON oi.id = m.operation_item_id
                JOIN operations o
                    ON o.id = oi.operation_id
                JOIN products p
                    ON p.id = oi.product_id
                JOIN warehouses w
                    ON w.id = m.warehouse_id
                WHERE o.status = 'posted'
                  AND o.posted_at <= ?";

        $params = [$asOf];

        if ($user['role'] === 'storekeeper') {
            $sql .=
                ' AND EXISTS (
                    SELECT 1
                    FROM user_warehouses uw
                    WHERE uw.user_id = ?
                      AND uw.warehouse_id = m.warehouse_id
                )';

            $params[] = (int) $user['id'];
        }

        if ($warehouse !== '') {
            $sql .= ' AND m.warehouse_id = ?';
            $params[] = (int) $warehouse;
        }

        if ($product !== '') {
            $sql .= ' AND oi.product_id = ?';
            $params[] = (int) $product;
        }

        $sql .=
            ' GROUP BY w.id, w.name, p.id, p.sku, p.name, p.unit
              ORDER BY w.id, p.id';

        $query = $pdo->prepare($sql);
        $query->execute($params);

        if ($format === 'csv') {
            header('Content-Type: text/csv; charset=utf-8');
            header(
                'Content-Disposition: attachment; filename="history-report.csv"'
            );

            $out = fopen('php://output', 'wb');

            if ($out === false) {
                throw new RuntimeException('Не удалось создать CSV.');
            }

            fwrite($out, "\xEF\xBB\xBF");

            fputcsv(
                $out,
                [
                    'Дата отчёта',
                    'ID склада',
                    'Склад',
                    'ID товара',
                    'Артикул',
                    'Товар',
                    'Ед.',
                    'Поступления',
                    'Списания',
                    'Перемещено на склад',
                    'Перемещено со склада',
                    'Корректировки (+/-)',
                    'Остаток',
                ],
                ',',
                '"',
                ''
            );

            while ($row = $query->fetch()) {
                foreach (
                    ['warehouse_name', 'sku', 'product_name', 'unit']
                    as $field
                ) {
                    if (
                        preg_match(
                            '/^[\x00-\x20]*[=+\-@\t\r\n]/u',
                            $row[$field]
                        )
                    ) {
                        $row[$field] = "'" . $row[$field];
                    }
                }

                fputcsv(
                    $out,
                    [
                        $asOf,
                        $row['warehouse_id'],
                        $row['warehouse_name'],
                        $row['product_id'],
                        $row['sku'],
                        $row['product_name'],
                        $row['unit'],
                        $row['receipts'],
                        $row['write_offs'],
                        $row['transfer_in'],
                        $row['transfer_out'],
                        $row['adjustments'],
                        $row['balance'],
                    ],
                    ',',
                    '"',
                    ''
                );
            }

            fclose($out);
            exit;
        }

        respond(200, [
            'at' => $asOf,
            'server_now' => $now,
            'rows' => $query->fetchAll(),
        ]);
    } catch (Throwable $exception) {
        respond(500, [
            'error' => 'Не удалось сформировать отчёт.',
        ]);
    }
}