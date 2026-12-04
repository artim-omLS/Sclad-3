<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Запускайте проверку из терминала.');
}

require_once __DIR__ . '/../backend/database.php';

$pdo = null;
$failed = false;

try {
    $pdo = connectDatabase();
    $pdo->beginTransaction();

    $query = $pdo->query(
        "SELECT
            operations.id AS operation_id,
            products.id AS new_product_id,
            operation_items.id AS item_id,
            stock_movements.warehouse_id
         FROM operations
         JOIN operation_items
             ON operation_items.operation_id = operations.id
         JOIN stock_movements
             ON stock_movements.operation_item_id = operation_items.id
         JOIN products
             ON NOT EXISTS (
                 SELECT 1
                 FROM operation_items AS existing_items
                 WHERE existing_items.operation_id = operations.id
                   AND existing_items.product_id = products.id
             )
         WHERE operations.status = 'posted'
         ORDER BY operations.id, products.id
         LIMIT 1"
    );

    $data = $query->fetch();

    if (!$data) {
        throw new RuntimeException(
            'Не найдена подходящая проведённая операция для проверки.'
        );
    }

    $checks = [
        [
            'name' => 'Добавление позиции',
            'sql' => 'INSERT INTO operation_items
                      (operation_id, product_id, quantity)
                      VALUES (?, ?, 1)',
            'params' => [
                (int) $data['operation_id'],
                (int) $data['new_product_id'],
            ],
            'expected' => 'Cannot add an item to a posted operation',
        ],
        [
            'name' => 'Добавление движения',
            'sql' => 'INSERT INTO stock_movements
                      (operation_item_id, warehouse_id, quantity_change)
                      VALUES (?, ?, 1)',
            'params' => [
                (int) $data['item_id'],
                (int) $data['warehouse_id'],
            ],
            'expected' => 'Cannot add a movement to a posted operation',
        ],
    ];

    foreach ($checks as $check) {
        try {
            $statement = $pdo->prepare($check['sql']);
            $statement->execute($check['params']);

            echo $check['name'] . ": ОШИБКА — вставка не заблокирована.\n";
            $failed = true;
        } catch (PDOException $exception) {
            if (
                $exception->getCode() === '45000' &&
                str_contains($exception->getMessage(), $check['expected'])
            ) {
                echo $check['name'] . ": заблокировано, всё верно.\n";
            } else {
                echo $check['name'] . ": неожиданная ошибка БД.\n";
                echo $exception->getMessage() . "\n";
                $failed = true;
            }
        }
    }
} catch (Throwable $exception) {
    echo "Не удалось выполнить проверку: "
        . $exception->getMessage() . "\n";
    $failed = true;
} finally {
    if ($pdo !== null && $pdo->inTransaction()) {
        $pdo->rollBack();
        echo "Проверочная транзакция отменена.\n";
    }
}

exit($failed ? 1 : 0);