<?php

declare(strict_types=1);

class AdminManagementError extends RuntimeException {}

function lockActiveAdmin(PDO $pdo, int $userId): void
{
    $query = $pdo->prepare(
        'SELECT u.is_active, r.code AS role
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.id = ?
         FOR UPDATE'
    );

    $query->execute([$userId]);
    $user = $query->fetch();

    if (
        !$user ||
        (int) $user['is_active'] !== 1 ||
        $user['role'] !== 'admin'
    ) {
        throw new AdminManagementError(
            'Доступ только для активного администратора.',
            403
        );
    }
}

$adminSettings = $method === 'GET'
    && $path === '/api/admin/settings';

$adminWarehouseCreate = $method === 'POST'
    && $path === '/api/admin/warehouses';

$adminWarehouseUpdate = $method === 'PUT' && preg_match(
    '#^/api/admin/warehouses/([1-9][0-9]*)$#',
    $path,
    $adminWarehouseMatches
);

$adminUserUpdate = $method === 'PUT' && preg_match(
    '#^/api/admin/users/([1-9][0-9]*)$#',
    $path,
    $adminUserMatches
);

if (
    $adminSettings ||
    $adminWarehouseCreate ||
    $adminWarehouseUpdate ||
    $adminUserUpdate
) {
    try {
        $pdo = connectDatabase();
        $actor = currentUser($pdo);

        if ($actor['role'] !== 'admin') {
            throw new AdminManagementError(
                'Доступ только для администратора.',
                403
            );
        }

        if ($adminSettings) {
            $users = $pdo->query(
                'SELECT u.id, u.full_name, u.email,
                        u.is_active, r.code AS role
                 FROM users u
                 JOIN roles r ON r.id = u.role_id
                 ORDER BY u.id'
            )->fetchAll();

            $warehouses = $pdo->query(
                'SELECT id, name, address, is_active
                 FROM warehouses
                 ORDER BY id'
            )->fetchAll();

            $assignments = $pdo->query(
                'SELECT user_id, warehouse_id
                 FROM user_warehouses
                 ORDER BY user_id, warehouse_id'
            )->fetchAll();

            respond(200, [
                'current_user_id' => (int) $actor['id'],
                'users' => $users,
                'warehouses' => $warehouses,
                'assignments' => $assignments,
            ]);
        }

        $data = readJson();
        $actorId = (int) $actor['id'];

        if ($adminWarehouseCreate || $adminWarehouseUpdate) {
            $name = $data['name'] ?? null;
            $address = $data['address'] ?? null;
            $active = $data['is_active'] ?? null;

            if (
                !is_string($name) ||
                !is_string($address) ||
                !is_int($active) ||
                !in_array($active, [0, 1], true)
            ) {
                throw new AdminManagementError(
                    'Проверьте название, адрес и статус склада.',
                    422
                );
            }

            $name = trim($name);
            $address = trim($address);

            if (
                $name === '' ||
                strlen($name) > 100 ||
                $address === '' ||
                strlen($address) > 255
            ) {
                throw new AdminManagementError(
                    'Укажите название и адрес допустимой длины.',
                    422
                );
            }

            $warehouseId = $adminWarehouseUpdate
                ? (int) $adminWarehouseMatches[1]
                : null;

            if (
                $warehouseId !== null &&
                ($warehouseId < 1 || $warehouseId > 2147483647)
            ) {
                throw new AdminManagementError(
                    'Склад не найден.',
                    404
                );
            }

            $pdo->beginTransaction();
            lockActiveAdmin($pdo, $actorId);

            if ($adminWarehouseCreate) {
                $query = $pdo->prepare(
                    'INSERT INTO warehouses
                        (name, address, is_active)
                     VALUES (?, ?, ?)'
                );

                $query->execute([
                    $name,
                    $address,
                    $active,
                ]);

                $warehouseId = (int) $pdo->lastInsertId();

                $query = $pdo->prepare(
                    'INSERT INTO stock_balances
                        (warehouse_id, product_id, quantity)
                     SELECT ?, id, 0
                     FROM products'
                );

                $query->execute([$warehouseId]);
            } else {
                $query = $pdo->prepare(
                    'SELECT id
                     FROM warehouses
                     WHERE id = ?
                     FOR UPDATE'
                );

                $query->execute([$warehouseId]);

                if (!$query->fetch()) {
                    throw new AdminManagementError(
                        'Склад не найден.',
                        404
                    );
                }

                $query = $pdo->prepare(
                    'UPDATE warehouses
                     SET name = ?, address = ?, is_active = ?
                     WHERE id = ?'
                );

                $query->execute([
                    $name,
                    $address,
                    $active,
                    $warehouseId,
                ]);
            }

            $pdo->commit();

            respond($adminWarehouseCreate ? 201 : 200, [
                'message' => 'Склад сохранён.',
                'warehouse_id' => $warehouseId,
            ]);
        }

        $targetId = (int) $adminUserMatches[1];
        $role = $data['role'] ?? null;
        $active = $data['is_active'] ?? null;
        $warehouseIds = $data['warehouse_ids'] ?? null;

        if ($targetId < 1 || $targetId > 2147483647) {
            throw new AdminManagementError(
                'Пользователь не найден.',
                404
            );
        }

        if (
            !is_string($role) ||
            !in_array($role, ['admin', 'storekeeper'], true) ||
            !is_int($active) ||
            !in_array($active, [0, 1], true)
        ) {
            throw new AdminManagementError(
                'Проверьте роль и статус пользователя.',
                422
            );
        }

        if (
            !is_array($warehouseIds) ||
            !array_is_list($warehouseIds) ||
            count($warehouseIds) > 100
        ) {
            throw new AdminManagementError(
                'Укажите не более 100 складов.',
                422
            );
        }

        $seen = [];

        foreach ($warehouseIds as $id) {
            if (
                !is_int($id) ||
                $id < 1 ||
                $id > 2147483647 ||
                isset($seen[$id])
            ) {
                throw new AdminManagementError(
                    'Проверьте список складов.',
                    422
                );
            }

            $seen[$id] = true;
        }

        sort($warehouseIds, SORT_NUMERIC);

        if (
            $targetId === $actorId &&
            ($role !== 'admin' || $active !== 1)
        ) {
            throw new AdminManagementError(
                'Нельзя отключить себя или снять с себя роль администратора.',
                409
            );
        }

        $pdo->beginTransaction();

        $ids = array_values(array_unique([
            $actorId,
            $targetId,
        ]));

        sort($ids, SORT_NUMERIC);

        $lock = $pdo->prepare(
            'SELECT id FROM users WHERE id = ? FOR UPDATE'
        );

        foreach ($ids as $id) {
            $lock->execute([$id]);

            if (!$lock->fetch()) {
                throw new AdminManagementError(
                    'Пользователь не найден.',
                    404
                );
            }
        }

        lockActiveAdmin($pdo, $actorId);

        $roleQuery = $pdo->prepare(
            'SELECT id FROM roles WHERE code = ?'
        );

        $roleQuery->execute([$role]);
        $roleId = $roleQuery->fetchColumn();

        if ($roleId === false) {
            throw new AdminManagementError(
                'Роль не найдена.',
                500
            );
        }

        $warehouseCheck = $pdo->prepare(
            'SELECT id FROM warehouses WHERE id = ?'
        );

        foreach ($warehouseIds as $id) {
            $warehouseCheck->execute([$id]);

            if (!$warehouseCheck->fetch()) {
                throw new AdminManagementError(
                    'Один из складов не найден.',
                    422
                );
            }
        }

        $update = $pdo->prepare(
            'UPDATE users
             SET role_id = ?, is_active = ?
             WHERE id = ?'
        );

        $update->execute([
            (int) $roleId,
            $active,
            $targetId,
        ]);

        $delete = $pdo->prepare(
            'DELETE FROM user_warehouses WHERE user_id = ?'
        );

        $delete->execute([$targetId]);

        $insert = $pdo->prepare(
            'INSERT INTO user_warehouses
                (user_id, warehouse_id)
             VALUES (?, ?)'
        );

        foreach ($warehouseIds as $id) {
            $insert->execute([$targetId, $id]);
        }

        $pdo->commit();

        respond(200, [
            'message' => 'Пользователь и доступ к складам сохранены.',
            'user_id' => $targetId,
        ]);
    } catch (AdminManagementError $exception) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }

        respond($exception->getCode(), [
            'error' => $exception->getMessage(),
        ]);
    } catch (Throwable $exception) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }

        if (
            $exception instanceof PDOException &&
            (int) ($exception->errorInfo[1] ?? 0) === 1062
        ) {
            respond(409, [
                'error' => 'Склад с таким названием уже существует.',
            ]);
        }

        respond(500, [
            'error' => 'Не удалось выполнить запрос администрирования.',
        ]);
    }
}