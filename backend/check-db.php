<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Запустите проверку из терминала.');
}

require_once __DIR__ . '/database.php';

try {
    $pdo = connectDatabase();

    $rolesCount = $pdo->query('SELECT COUNT(*) FROM roles')->fetchColumn();
    $productsCount = $pdo->query('SELECT COUNT(*) FROM products')->fetchColumn();
    $warehousesCount = $pdo->query('SELECT COUNT(*) FROM warehouses')->fetchColumn();

    echo "Подключение к базе успешно!\n";
    echo "Ролей: {$rolesCount}\n";
    echo "Товаров: {$productsCount}\n";
    echo "Складов: {$warehousesCount}\n";
} catch (Throwable $exception) {
    fwrite(
        STDERR,
        "Не удалось подключиться к базе или прочитать данные.\n"
    );
    exit(1);
}