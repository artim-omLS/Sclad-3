<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    exit("Запускайте только из терминала.\n");
}

require_once __DIR__ . '/../backend/database.php';

$directory = $argv[1] ?? '';

if (!is_dir($directory)) {
    exit("Временная папка не найдена.\n");
}

$pdo = null;

try {
    $pdo = connectDatabase();
    $pdo->beginTransaction();

    $lock = $pdo->prepare(
        'SELECT id FROM users WHERE id = ? AND email = ? FOR UPDATE'
    );
    $lock->execute([2, 'admin@example.com']);

    if ($lock->fetchColumn() === false) {
        throw new RuntimeException('Тестовый администратор не найден.');
    }

    file_put_contents($directory . '/parallel-ready.txt', 'ready');
    $check = $pdo->prepare(
        "SELECT ID
         FROM information_schema.PROCESSLIST
         WHERE ID <> CONNECTION_ID()
           AND DB = DATABASE()
           AND INFO LIKE ?
           AND INFO LIKE ?"
    );

    $deadline = microtime(true) + 90;
    $found = false;

    while (microtime(true) < $deadline) {
        $check->execute([
            '%SELECT users.id, users.is_active%',
            '%FOR UPDATE%',
        ]);

        $connections = $check->fetchAll();

        if (count($connections) >= 2) {
            file_put_contents(
                $directory . '/parallel-report.txt',
                'Два запроса одновременно дошли до базы.'
            );
            $found = true;
            break;
        }

        usleep(200000);
    }

    if (!$found) {
        file_put_contents(
            $directory . '/parallel-report.txt',
            'Не удалось подтвердить одновременное выполнение.'
        );
    }
} catch (Throwable $exception) {
    file_put_contents(
        $directory . '/parallel-report.txt',
        'Ошибка проверки: ' . $exception->getMessage()
    );
} finally {
    if ($pdo !== null && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
}