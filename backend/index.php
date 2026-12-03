<?php

declare(strict_types=1);

require_once __DIR__ . '/database.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

ini_set('session.use_strict_mode', '1');

session_set_cookie_params([
    'httponly' => true,
    'secure' => false,
    'samesite' => 'Strict',
    'path' => '/',
]);

session_start();


function respond(int $status, array $data): never
{
    http_response_code($status);

    echo json_encode(
        $data,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    exit;
}

function readJson(): array
{
    $contentType = $_SERVER['CONTENT_TYPE'] ?? '';
    $contentType = strtolower(trim(explode(';', $contentType)[0]));

    if ($contentType !== 'application/json') {
        respond(415, [
            'error' => 'Отправьте данные в формате application/json.',
        ]);
    }

    $raw = file_get_contents('php://input');

    if ($raw === false || strlen($raw) > 10000) {
        respond(400, [
            'error' => 'Не удалось прочитать данные запроса.',
        ]);
    }

    try {
        $data = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $exception) {
        respond(400, [
            'error' => 'Некорректный JSON.',
        ]);
    }

    if (!is_array($data) || array_is_list($data)) {
        respond(400, [
            'error' => 'Ожидается JSON-объект.',
        ]);
    }

    return $data;
}

function currentUser(PDO $pdo): array
{
    $userId = $_SESSION['user_id'] ?? null;

    if (!is_int($userId)) {
        respond(401, [
            'error' => 'Сначала войдите в систему.',
        ]);
    }

    $query = $pdo->prepare(
        'SELECT users.id, users.full_name, users.email,
                users.is_active, roles.code AS role
         FROM users
         JOIN roles ON roles.id = users.role_id
         WHERE users.id = ?'
    );

    $query->execute([$userId]);
    $user = $query->fetch();

    if (!$user || (int) $user['is_active'] !== 1) {
        unset($_SESSION['user_id']);

        respond(401, [
            'error' => 'Пользователь недоступен.',
        ]);
    }

    return $user;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);

if ($path === '/api/health' && $method === 'GET') {
    respond(200, [
        'status' => 'ok',
        'message' => 'API работает.',
    ]);
}

if ($path === '/api/register' && $method === 'POST') {
    $data = readJson();

    $fullName = $data['full_name'] ?? null;
    $email = $data['email'] ?? null;
    $password = $data['password'] ?? null;

    if (!is_string($fullName) || !is_string($email) || !is_string($password)) {
        respond(400, [
            'error' => 'Укажите имя, email и пароль.',
        ]);
    }

    $fullName = trim($fullName);
    $email = strtolower(trim($email));

    if (
        $fullName === '' ||
        strlen($fullName) > 150 ||
        strlen($email) > 190 ||
        !filter_var($email, FILTER_VALIDATE_EMAIL)
    ) {
        respond(400, [
            'error' => 'Проверьте имя и email.',
        ]);
    }

    if (strlen($password) < 8 || strlen($password) > 128) {
        respond(400, [
            'error' => 'Пароль должен содержать от 8 до 128 байт.',
        ]);
    }

    try {
        $pdo = connectDatabase();

        $roleQuery = $pdo->prepare(
            'SELECT id FROM roles WHERE code = ?'
        );
        $roleQuery->execute(['storekeeper']);
        $roleId = $roleQuery->fetchColumn();

        if ($roleId === false) {
            respond(500, [
                'error' => 'Роль кладовщика не найдена.',
            ]);
        }

        $passwordHash = password_hash($password, PASSWORD_DEFAULT);

        $query = $pdo->prepare(
            'INSERT INTO users (role_id, full_name, email, password_hash)
             VALUES (?, ?, ?, ?)'
        );

        $query->execute([
            $roleId,
            $fullName,
            $email,
            $passwordHash,
        ]);

        respond(201, [
            'message' => 'Пользователь зарегистрирован.',
            'user' => [
                'id' => (int) $pdo->lastInsertId(),
                'full_name' => $fullName,
                'email' => $email,
                'role' => 'storekeeper',
            ],
        ]);
    } catch (PDOException $exception) {

        if ((int) ($exception->errorInfo[1] ?? 0) === 1062) {
            respond(409, [
                'error' => 'Пользователь с таким email уже существует.',
            ]);
        }

        respond(500, [
            'error' => 'Не удалось зарегистрировать пользователя.',
        ]);
    }
}

if ($path === '/api/login' && $method === 'POST') {
    $data = readJson();

    $email = $data['email'] ?? null;
    $password = $data['password'] ?? null;

    if (!is_string($email) || !is_string($password)) {
        respond(400, [
            'error' => 'Укажите email и пароль.',
        ]);
    }

    $email = strtolower(trim($email));

    try {
        $pdo = connectDatabase();

        $query = $pdo->prepare(
            'SELECT users.id, users.full_name, users.email,
                    users.password_hash, users.is_active,
                    roles.code AS role
             FROM users
             JOIN roles ON roles.id = users.role_id
             WHERE users.email = ?'
        );

        $query->execute([$email]);
        $user = $query->fetch();

        if (
            !$user ||
            (int) $user['is_active'] !== 1 ||
            !password_verify($password, $user['password_hash'])
        ) {
            respond(401, [
                'error' => 'Неверный email или пароль.',
            ]);
        }

        session_regenerate_id(true);
        $_SESSION['user_id'] = (int) $user['id'];

        respond(200, [
            'message' => 'Вход выполнен.',
            'user' => [
                'id' => (int) $user['id'],
                'full_name' => $user['full_name'],
                'email' => $user['email'],
                'role' => $user['role'],
            ],
        ]);
    } catch (PDOException $exception) {
        respond(500, [
            'error' => 'Не удалось выполнить вход.',
        ]);
    }
}

if ($path === '/api/me' && $method === 'GET') {
    $userId = $_SESSION['user_id'] ?? null;

    if (!is_int($userId)) {
        respond(401, [
            'error' => 'Сначала войдите в систему.',
        ]);
    }

    try {
        $pdo = connectDatabase();

        $query = $pdo->prepare(
            'SELECT users.id, users.full_name, users.email,
                    users.is_active, roles.code AS role
             FROM users
             JOIN roles ON roles.id = users.role_id
             WHERE users.id = ?'
        );

        $query->execute([$userId]);
        $user = $query->fetch();

        if (!$user || (int) $user['is_active'] !== 1) {
            unset($_SESSION['user_id']);

            respond(401, [
                'error' => 'Пользователь недоступен.',
            ]);
        }

        respond(200, [
            'user' => [
                'id' => (int) $user['id'],
                'full_name' => $user['full_name'],
                'email' => $user['email'],
                'role' => $user['role'],
            ],
        ]);
    } catch (PDOException $exception) {
        respond(500, [
            'error' => 'Не удалось получить пользователя.',
        ]);
    }
}

if ($path === '/api/logout' && $method === 'POST') {
    $_SESSION = [];

    setcookie(session_name(), '', [
        'expires' => time() - 3600,
        'path' => '/',
        'httponly' => true,
        'secure' => false,
        'samesite' => 'Strict',
    ]);

    session_destroy();

    respond(200, [
        'message' => 'Выход выполнен.',
    ]);
}

if ($path === '/api/warehouses' && $method === 'GET') {
    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);

        if ($user['role'] === 'admin') {
            $query = $pdo->query(
                'SELECT id, name, address, is_active
                 FROM warehouses
                 ORDER BY id'
            );
        } elseif ($user['role'] === 'storekeeper') {
            $query = $pdo->prepare(
                'SELECT warehouses.id, warehouses.name,
                        warehouses.address, warehouses.is_active
                 FROM warehouses
                 JOIN user_warehouses
                     ON user_warehouses.warehouse_id = warehouses.id
                 WHERE user_warehouses.user_id = ?
                 ORDER BY warehouses.id'
            );

            $query->execute([(int) $user['id']]);
        } else {
            respond(403, [
                'error' => 'Недостаточно прав.',
            ]);
        }

        respond(200, [
            'warehouses' => $query->fetchAll(),
        ]);
    } catch (PDOException $exception) {
        respond(500, [
            'error' => 'Не удалось получить список складов.',
        ]);
    }
}

if (
    $method === 'GET' &&
    preg_match('#^/api/warehouses/([1-9][0-9]*)$#', $path, $matches)
) {
    $warehouseId = (int) $matches[1];

    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);

        if ($user['role'] === 'admin') {
            $query = $pdo->prepare(
                'SELECT id, name, address, is_active
                 FROM warehouses
                 WHERE id = ?'
            );

            $query->execute([$warehouseId]);
        } elseif ($user['role'] === 'storekeeper') {
            $query = $pdo->prepare(
                'SELECT warehouses.id, warehouses.name,
                        warehouses.address, warehouses.is_active
                 FROM warehouses
                 JOIN user_warehouses
                     ON user_warehouses.warehouse_id = warehouses.id
                 WHERE warehouses.id = ?
                   AND user_warehouses.user_id = ?'
            );

            $query->execute([$warehouseId, (int) $user['id']]);
        } else {
            respond(403, [
                'error' => 'Недостаточно прав.',
            ]);
        }

        $warehouse = $query->fetch();

        if (!$warehouse) {
            if ($user['role'] === 'storekeeper') {
                respond(403, [
                    'error' => 'Нет доступа к этому складу.',
                ]);
            }

            respond(404, [
                'error' => 'Склад не найден.',
            ]);
        }

        respond(200, [
            'warehouse' => $warehouse,
        ]);
    } catch (PDOException $exception) {
        respond(500, [
            'error' => 'Не удалось получить склад.',
        ]);
    }
}

if ($path === '/api/admin/users' && $method === 'GET') {
    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);

        if ($user['role'] !== 'admin') {
            respond(403, [
                'error' => 'Доступ только для администратора.',
            ]);
        }

        $query = $pdo->query(
            'SELECT users.id, users.full_name, users.email,
                    users.is_active, roles.code AS role
             FROM users
             JOIN roles ON roles.id = users.role_id
             ORDER BY users.id'
        );

        respond(200, [
            'users' => $query->fetchAll(),
        ]);
    } catch (PDOException $exception) {
        respond(500, [
            'error' => 'Не удалось получить список пользователей.',
        ]);
    }
}

respond(404, [
    'error' => 'Адрес или метод запроса не найден.',
]);