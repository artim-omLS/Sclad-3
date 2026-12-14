<?php

declare(strict_types=1);

$path = parse_url(
    $_SERVER['REQUEST_URI'] ?? '/',
    PHP_URL_PATH
);

if (!is_string($path)) {
    http_response_code(400);
    exit('Некорректный адрес.');
}

if ($path === '/api' || str_starts_with($path, '/api/')) {
    require __DIR__ . '/backend/index.php';
    exit;
}


if ($path === '/') {
    $path = '/index.html';
}

$allowed = preg_match(
    '#^/(?:[A-Za-z0-9_-]+\.html|css/[A-Za-z0-9_-]+\.css|js/[A-Za-z0-9_-]+\.js|data/warehouse-test\.json)$#',
    $path
);

if (!$allowed) {
    http_response_code(404);
    exit('Страница не найдена.');
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method !== 'GET' && $method !== 'HEAD') {
    http_response_code(405);
    header('Allow: GET, HEAD');
    exit('Метод не поддерживается.');
}

$file = realpath(__DIR__ . $path);
$projectRoot = realpath(__DIR__);

if (
    $file === false ||
    $projectRoot === false ||
    !str_starts_with($file, $projectRoot . DIRECTORY_SEPARATOR) ||
    !is_file($file)
) {
    http_response_code(404);
    exit('Страница не найдена.');
}

$extension = strtolower(pathinfo($file, PATHINFO_EXTENSION));

$contentTypes = [
    'html' => 'text/html; charset=utf-8',
    'css' => 'text/css; charset=utf-8',
    'js' => 'application/javascript; charset=utf-8',
    'json' => 'application/json; charset=utf-8',
];

header('Content-Type: ' . $contentTypes[$extension]);
header('X-Content-Type-Options: nosniff');

if ($method === 'GET') {
    readfile($file);
}