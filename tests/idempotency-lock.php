<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    exit("Только для запуска в терминале.\n");
}

require_once __DIR__ . '/../backend/database.php';

$directory = $argv[1] ?? '';
$warehouseText = $argv[2] ?? '';

if (
    !is_dir($directory) ||
    !preg_match('/^[1-9][0-9]*$/D', $warehouseText)
) {
    exit("Некорректные параметры теста.\n");
}

$pdo = null;

try {
    $pdo = connectDatabase();
    $pdo->beginTransaction();
    
    $lock = $pdo->prepare(
        'SELECT id FROM warehouses WHERE id = ? FOR UPDATE'
    );

    $lock->execute([(int) $warehouseText]);

    if ($lock->fetchColumn() === false) {
        throw new RuntimeException('Склад для теста не найден.');
    }

    file_put_contents($directory . '/ready.txt', 'ready');

    $deadline = microtime(true) + 35;
    $confirmed = false;

    while (microtime(true) < $deadline) {
        $query = $pdo->query(
            'SELECT waiting.trx_mysql_thread_id, waiting.trx_query
             FROM information_schema.INNODB_LOCK_WAITS AS waits
             JOIN information_schema.INNODB_TRX AS waiting
               ON waiting.trx_id = waits.requesting_trx_id'
        );

        $waits = $query->fetchAll();
        $warehouseThreads = [];
        $keyThreads = [];

        foreach ($waits as $wait) {
            $sql = (string) ($wait['trx_query'] ?? '');
            $thread = (string) $wait['trx_mysql_thread_id'];

            if (
                preg_match(
                    '/\bFROM\s+warehouses\b.*\bFOR\s+UPDATE\b/is',
                    $sql
                )
            ) {
                $warehouseThreads[$thread] = true;
            }

            if (
                preg_match(
                    '/\bINSERT\s+INTO\s+operation_requests\b/is',
                    $sql
                )
            ) {
                $keyThreads[$thread] = true;
            }
        }

        foreach ($warehouseThreads as $thread => $_) {
            foreach ($keyThreads as $other => $_unused) {
                if ($thread !== $other) {
                    $confirmed = true;
                    break 2;
                }
            }
        }

        if ($confirmed) {
            break;
        }

        usleep(150000);
    }

    file_put_contents(
        $directory . '/report.txt',
        $confirmed
            ? 'Подтверждены два одновременно ожидающих запроса.'
            : 'Одновременное ожидание не подтверждено.'
    );
} catch (Throwable $exception) {
    file_put_contents(
        $directory . '/report.txt',
        'Ошибка проверки блокировок: ' . $exception->getMessage()
    );
} finally {
    if ($pdo !== null && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
}