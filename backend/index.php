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
if ($path === '/api/csrf' && $method === 'GET') {
    if (
        !isset($_SESSION['csrf_token']) ||
        !is_string($_SESSION['csrf_token'])
    ) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }

    respond(200, [
        'csrf_token' => $_SESSION['csrf_token'],
    ]);
}

if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
    $expected = $_SESSION['csrf_token'] ?? null;
    $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? null;

    if (
        !is_string($expected) ||
        !is_string($provided) ||
        !hash_equals($expected, $provided)
    ) {
        respond(403, [
            'error' => 'Ошибка проверки безопасности. Обновите страницу и повторите действие.',
        ]);
    }
}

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

     if (strlen($password) < 8 || strlen($password) > 72) {
        respond(400, [
            'error' => 'Пароль должен содержать от 8 до 72 байт.',
        ]);
    }

    if (str_contains($password, "\0")) {
        respond(400, [
            'error' => 'Пароль содержит недопустимый символ.',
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

            $passwordHash = password_hash($password, PASSWORD_BCRYPT);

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

$isStockRequest = preg_match(
    '#^/api/warehouses/([1-9][0-9]*)/stock$#',
    $path,
    $stockMatches
);

if (
    $method === 'GET' &&
    (
        $path === '/api/products' ||
        $path === '/api/suppliers' ||
        $isStockRequest
    )
) {
    try {
        $pdo = connectDatabase();

        $user = currentUser($pdo);

        if (
            $user['role'] !== 'admin' &&
            $user['role'] !== 'storekeeper'
        ) {
            respond(403, [
                'error' => 'Недостаточно прав.',
            ]);
        }

        if ($path === '/api/products') {
            $query = $pdo->query(
                     'SELECT products.id, products.sku, products.barcode,
                        products.name, products.unit,
                        products.min_quantity, products.is_active,
                        products.supplier_id,
                        suppliers.name AS supplier_name
                 FROM products
                 LEFT JOIN suppliers
                     ON suppliers.id = products.supplier_id
                 ORDER BY products.id'
            );

            respond(200, [
                'products' => $query->fetchAll(),
            ]);
        }

        if ($path === '/api/suppliers') {
            $query = $pdo->query(
                'SELECT id, name, contact_name, phone, email
                 FROM suppliers
                 ORDER BY id'
            );

            respond(200, [
                'suppliers' => $query->fetchAll(),
            ]);
        }

        $warehouseId = (int) $stockMatches[1];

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
        } else {

            $accessQuery = $pdo->prepare(
                'SELECT warehouse_id
                 FROM user_warehouses
                 WHERE user_id = ?
                   AND warehouse_id = ?'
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
        }

        $stockQuery = $pdo->prepare(
            'SELECT products.id AS product_id,
                    products.sku,
                    products.name,
                    products.unit,
                    products.min_quantity,
                    stock_balances.quantity,
                    CAST(stock_balances.`version` AS CHAR) AS version,
                    CASE
                        WHEN stock_balances.quantity < products.min_quantity
                        THEN 1
                        ELSE 0
                    END AS is_below_minimum
             FROM stock_balances
             JOIN products
                 ON products.id = stock_balances.product_id
             WHERE stock_balances.warehouse_id = ?
             ORDER BY products.id'
        );

        $stockQuery->execute([$warehouseId]);

        respond(200, [
            'warehouse_id' => $warehouseId,
            'stock' => $stockQuery->fetchAll(),
        ]);
    } catch (PDOException $exception) {
        respond(500, [
            'error' => 'Не удалось получить данные.',
        ]);
    }
}

$isSupplierCreate = $method === 'POST' && $path === '/api/suppliers';

$isSupplierUpdate = $method === 'PUT' && preg_match(
    '#^/api/suppliers/([1-9][0-9]*)$#',
    $path,
    $supplierMatches
);

if ($isSupplierCreate || $isSupplierUpdate) {
    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);

        if ($user['role'] !== 'admin') {
            respond(403, [
                'error' => 'Изменять поставщиков может только администратор.',
            ]);
        }

        $data = readJson();

        $limits = [
            'name' => 150,
            'contact_name' => 150,
            'phone' => 40,
            'email' => 190,
        ];

        $values = [];

        foreach ($limits as $field => $maxLength) {
            $value = $data[$field] ?? null;

            if ($value !== null && !is_string($value)) {
                respond(422, [
                    'error' => "Поле {$field} должно быть строкой.",
                ]);
            }

            if (is_string($value)) {
                $value = trim($value);
            }

            if ($field === 'name' && ($value === null || $value === '')) {
                respond(422, [
                    'error' => 'Укажите название поставщика.',
                ]);
            }

            if ($value !== null && strlen($value) > $maxLength) {
                respond(422, [
                    'error' => "Поле {$field} слишком длинное.",
                ]);
            }

            if ($field !== 'name' && $value === '') {
                $value = null;
            }

            $values[$field] = $value;
        }

        if (
            $values['email'] !== null &&
            !filter_var($values['email'], FILTER_VALIDATE_EMAIL)
        ) {
            respond(422, [
                'error' => 'Проверьте email поставщика.',
            ]);
        }

        if ($isSupplierCreate) {
            $query = $pdo->prepare(
                'INSERT INTO suppliers (name, contact_name, phone, email)
                 VALUES (?, ?, ?, ?)'
            );

            $query->execute([
                $values['name'],
                $values['contact_name'],
                $values['phone'],
                $values['email'],
            ]);

            respond(201, [
                'message' => 'Поставщик добавлен.',
                'supplier' => [
                    'id' => (int) $pdo->lastInsertId(),
                    'name' => $values['name'],
                    'contact_name' => $values['contact_name'],
                    'phone' => $values['phone'],
                    'email' => $values['email'],
                ],
            ]);
        }

        $supplierId = (int) $supplierMatches[1];

        $checkQuery = $pdo->prepare(
            'SELECT id FROM suppliers WHERE id = ?'
        );
        $checkQuery->execute([$supplierId]);

        if ($checkQuery->fetchColumn() === false) {
            respond(404, [
                'error' => 'Поставщик не найден.',
            ]);
        }

        $query = $pdo->prepare(
            'UPDATE suppliers
             SET name = ?, contact_name = ?, phone = ?, email = ?
             WHERE id = ?'
        );

        $query->execute([
            $values['name'],
            $values['contact_name'],
            $values['phone'],
            $values['email'],
            $supplierId,
        ]);

        respond(200, [
            'message' => 'Поставщик обновлён.',
            'supplier' => [
                'id' => $supplierId,
                'name' => $values['name'],
                'contact_name' => $values['contact_name'],
                'phone' => $values['phone'],
                'email' => $values['email'],
            ],
        ]);
    } catch (PDOException $exception) {
        if ((int) ($exception->errorInfo[1] ?? 0) === 1062) {
            respond(409, [
                'error' => 'Поставщик с таким названием уже существует.',
            ]);
        }

        respond(500, [
            'error' => 'Не удалось сохранить поставщика.',
        ]);
    }
}

$isProductCreate = $method === 'POST' && $path === '/api/products';

$isProductUpdate = $method === 'PUT' && preg_match(
    '#^/api/products/([1-9][0-9]*)$#',
    $path,
    $productMatches
);

if ($isProductCreate || $isProductUpdate) {
    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);

        if ($user['role'] !== 'admin') {
            respond(403, [
                'error' => 'Изменять товары может только администратор.',
            ]);
        }

        $data = readJson();

        $limits = [
            'sku' => 50,
            'barcode' => 50,
            'name' => 150,
            'unit' => 30,
        ];

        $values = [];

        foreach ($limits as $field => $maxLength) {
            $value = $data[$field] ?? null;

            if (!is_string($value)) {
                respond(422, [
                    'error' => "Поле {$field} должно быть строкой.",
                ]);
            }

            $value = trim($value);

            if ($value === '' || strlen($value) > $maxLength) {
                respond(422, [
                    'error' => "Проверьте поле {$field}.",
                ]);
            }

            $values[$field] = $value;
        }

        $minQuantity = $data['min_quantity'] ?? null;

        if (
            !is_int($minQuantity) ||
            $minQuantity < 0 ||
            $minQuantity > 2147483647
        ) {
            respond(422, [
                'error' => 'Минимальный остаток должен быть целым неотрицательным числом.',
            ]);
        }


        $supplierId = $data['supplier_id'] ?? null;

        if (
            $supplierId !== null &&
            (
                !is_int($supplierId) ||
                $supplierId < 1 ||
                $supplierId > 2147483647
            )
        ) {
            respond(422, [
                'error' => 'Укажите корректный ID поставщика или null.',
            ]);
        }
        $isActive = null;

        if (array_key_exists('is_active', $data)) {
            if (
                !is_int($data['is_active']) ||
                !in_array($data['is_active'], [0, 1], true)
            ) {
                respond(422, [
                    'error' => 'Поле is_active должно быть числом 0 или 1.',
                ]);
            }

            $isActive = $data['is_active'];
        }
        if ($isProductCreate) {
            $pdo->beginTransaction();

                      $query = $pdo->prepare(
                'INSERT INTO products
                    (supplier_id, sku, barcode, name, unit, min_quantity, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?)'
            );

                    $query->execute([
                $supplierId,
                $values['sku'],
                $values['barcode'],
                $values['name'],
                $values['unit'],
                $minQuantity,
                $isActive ?? 1,
            ]);
            $productId = (int) $pdo->lastInsertId();

            $balancesQuery = $pdo->prepare(
                'INSERT INTO stock_balances
                    (warehouse_id, product_id, quantity)
                 SELECT id, ?, 0
                 FROM warehouses'
            );

            $balancesQuery->execute([$productId]);

            $pdo->commit();

            respond(201, [
                'message' => 'Товар добавлен.',
                'product' => [
                    'id' => $productId,
                    'sku' => $values['sku'],
                    'barcode' => $values['barcode'],
                    'name' => $values['name'],
                    'unit' => $values['unit'],
                    'min_quantity' => $minQuantity,
                    'supplier_id' => $supplierId,
                ],
            ]);
        }

        $productId = (int) $productMatches[1];

        $checkQuery = $pdo->prepare(
            'SELECT id FROM products WHERE id = ?'
        );
        $checkQuery->execute([$productId]);

        if ($checkQuery->fetchColumn() === false) {
            respond(404, [
                'error' => 'Товар не найден.',
            ]);
        }

                     $query = $pdo->prepare(
            'UPDATE products
             SET supplier_id = CASE
                     WHEN ? = 1 THEN ?
                     ELSE supplier_id
                 END,
                 sku = ?, barcode = ?, name = ?, unit = ?,
                 min_quantity = ?,
                 is_active = COALESCE(?, is_active)
             WHERE id = ?'
        );

        $query->execute([
            array_key_exists('supplier_id', $data) ? 1 : 0,
            $supplierId,
            $values['sku'],
            $values['barcode'],
            $values['name'],
            $values['unit'],
            $minQuantity,
            $isActive,
            $productId,
        ]);

        $updatedQuery = $pdo->prepare(
            'SELECT supplier_id, is_active
             FROM products
             WHERE id = ?'
        );
        $updatedQuery->execute([$productId]);
        $updatedProduct = $updatedQuery->fetch();

        respond(200, [
            'message' => 'Товар обновлён.',
            'product' => [
                'id' => $productId,
                'sku' => $values['sku'],
                'barcode' => $values['barcode'],
                'name' => $values['name'],
                'unit' => $values['unit'],
                'min_quantity' => $minQuantity,
                'supplier_id' => $updatedProduct['supplier_id'] === null
                    ? null
                    : (int) $updatedProduct['supplier_id'],
                'is_active' => (int) $updatedProduct['is_active'],
            ],
        ]);
    } catch (PDOException $exception) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }

        $databaseError = (int) ($exception->errorInfo[1] ?? 0);

        if ($databaseError === 1062) {
            respond(409, [
                'error' => 'Товар с таким артикулом или штрихкодом уже существует.',
            ]);
        }

        if ($databaseError === 1452) {
            respond(422, [
                'error' => 'Указанный поставщик не найден.',
            ]);
        }

        respond(500, [
            'error' => 'Не удалось сохранить товар.',
        ]);
    }
}

$isProductDelete = $method === 'DELETE' && preg_match(
    '#^/api/products/([1-9][0-9]*)$#',
    $path,
    $deleteProductMatches
);

if ($isProductDelete) {
    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);

        if ($user['role'] !== 'admin') {
            respond(403, [
                'error' => 'Отключать товары может только администратор.',
            ]);
        }

        $productId = (int) $deleteProductMatches[1];

        $pdo->beginTransaction();

        $query = $pdo->prepare(
            'SELECT id
             FROM products
             WHERE id = ?
             FOR UPDATE'
        );
        $query->execute([$productId]);

        if (!$query->fetch()) {
            $pdo->rollBack();

            respond(404, [
                'error' => 'Товар не найден.',
            ]);
        }

        $update = $pdo->prepare(
            'UPDATE products SET is_active = 0 WHERE id = ?'
        );
        $update->execute([$productId]);

        $pdo->commit();

        respond(200, [
            'message' => 'Товар отключён. История сохранена.',
            'product_id' => $productId,
            'is_active' => 0,
        ]);
    } catch (Throwable $exception) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }

        respond(500, [
            'error' => 'Не удалось отключить товар.',
        ]);
    }
}

$isSupplierDelete = $method === 'DELETE' && preg_match(
    '#^/api/suppliers/([1-9][0-9]*)$#',
    $path,
    $deleteSupplierMatches
);

if ($isSupplierDelete) {
    try {
        $pdo = connectDatabase();
        $user = currentUser($pdo);

        if ($user['role'] !== 'admin') {
            respond(403, [
                'error' => 'Удалять поставщиков может только администратор.',
            ]);
        }

        $supplierId = (int) $deleteSupplierMatches[1];

        $query = $pdo->prepare(
            'DELETE FROM suppliers WHERE id = ?'
        );
        $query->execute([$supplierId]);

        if ($query->rowCount() === 0) {
            respond(404, [
                'error' => 'Поставщик не найден.',
            ]);
        }

        respond(200, [
            'message' => 'Поставщик удалён.',
            'supplier_id' => $supplierId,
        ]);
    } catch (PDOException $exception) {
        $databaseError = (int) ($exception->errorInfo[1] ?? 0);

        if ($databaseError === 1451) {
            respond(409, [
                'error' => 'Нельзя удалить поставщика: к нему привязаны товары.',
            ]);
        }

        respond(500, [
            'error' => 'Не удалось удалить поставщика.',
        ]);
    }
}
require_once __DIR__ . '/operation-read.php';
require_once __DIR__ . '/admin-management.php';
require_once __DIR__ . '/operations.php';
require_once __DIR__ . '/inventories.php';
require_once __DIR__ . '/reports.php';
require_once __DIR__ . '/history-report.php';
require_once __DIR__ . '/corrections.php';
require_once __DIR__ . '/journal.php';
respond(404, [
    'error' => 'Адрес или метод запроса не найден.',
]);