> Актуализация для четвёртой недели: изменяющие запросы API,
> включая вход и регистрацию, требуют CSRF-токен.
> Сначала получите токен через `GET /api/csrf`, затем передайте его
> в заголовке `X-CSRF-Token` вместе с cookie той же сессии.
> Старые примеры запросов ниже без токена нужно дополнить.
>
> История движений загружается страницами: следующий запрос
> использует `before_id` из поля `next_before_id` ответа.


# Описание API

Страницы сайта подключены к API.

Адрес при локальном запуске:

http://127.0.0.1:8081

Ответы приходят в формате JSON. Для запросов с данными
нужно указать Content-Type: application/json.

После входа сервер сохраняет сессию в cookie. Для работы
с защищёнными запросами нужно передавать этот cookie.

Числа в JSON, например ID товара и количество, передаются
как числа, без кавычек. Значения ID в примерах могут
отличаться от значений в вашей базе.

## Проверка сервера

GET /api/health

Проверяет, что сервер отвечает.

Пример ответа, код 200:

```json
{"status":"ok","message":"API работает."}
```

## Регистрация и вход

### Регистрация

POST /api/register

Поля: full_name, email, password.

Пример запроса:

```json
{
  "full_name": "Test User",
  "email": "test@example.com",
  "password": "TestPass123!"
}
```

Пример ответа, код 201:

```json
{
  "message": "Пользователь зарегистрирован.",
  "user": {
    "id": 1,
    "full_name": "Test User",
    "email": "test@example.com",
    "role": "storekeeper"
  }
}
```

При регистрации создаётся кладовщик. Пароль должен содержать
от от 8 до 72 байт. Если email уже занят, возвращается код 409.

### Вход

POST /api/login

Поля: email, password.

Пример запроса:

```json
{
  "email": "admin@example.com",
  "password": "TestPass123!"
}
```

Пример ответа, код 200:

```json
{
  "message": "Вход выполнен.",
  "user": {
    "id": 1,
    "full_name": "Test Admin",
    "email": "admin@example.com",
    "role": "admin"
  }
}
```

При неверном email или пароле возвращается код 401.

### Текущий пользователь

GET /api/me

Пример ответа, код 200:

```json
{
  "user": {
    "id": 1,
    "full_name": "Test Admin",
    "email": "admin@example.com",
    "role": "admin"
  }
}
```

### Выход

POST /api/logout

Тело запроса не требуется.

Пример ответа, код 200:

```json
{"message":"Выход выполнен."}
```

## Склады и пользователи

Для этих запросов нужен вход в систему. Кладовщик получает
доступ только к назначенным ему складам.

### Список складов

GET /api/warehouses

Пример ответа, код 200:

```json
{
  "warehouses": [
    {
      "id": 1,
      "name": "Склад А",
      "address": "ул. Складская, 1",
      "is_active": 1
    }
  ]
}
```

### Один склад

GET /api/warehouses/{id}

Пример ответа, код 200:

```json
{
  "warehouse": {
    "id": 1,
    "name": "Склад А",
    "address": "ул. Складская, 1",
    "is_active": 1
  }
}
```

### Список пользователей

GET /api/admin/users

Доступен только администратору.

Пример ответа, код 200:

```json
{
  "users": [
    {
      "id": 1,
      "full_name": "Test Admin",
      "email": "admin@example.com",
      "is_active": 1,
      "role": "admin"
    }
  ]
}
```

## Товары и поставщики

Списки доступны авторизованным пользователям. Создавать
и изменять товары и поставщиков может только администратор.

### Список товаров

GET /api/products

Пример ответа, код 200:

```json
{
  "products": [
    {
      "id": 1,
      "sku": "A-001",
      "barcode": "4600001000011",
      "name": "Кабель USB-C 1м",
      "unit": "шт",
      "min_quantity": 5,
      "is_active": 1,
      "supplier_name": "ООО «ТехноСнаб»"
    }
  ]
}
```

### Создание товара

POST /api/products

Пример запроса:

```json
{
  "sku": "TEST-001",
  "barcode": "1234567890123",
  "name": "Test Product",
  "unit": "pcs",
  "min_quantity": 3,
  "supplier_id": 1
}
```

Пример ответа, код 201:

```json
{
  "message": "Товар добавлен.",
  "product": {
    "id": 4,
    "sku": "TEST-001",
    "barcode": "1234567890123",
    "name": "Test Product",
    "unit": "pcs",
    "min_quantity": 3,
    "supplier_id": 1
  }
}
```

### Изменение товара

PUT /api/products/{id}

Поля такие же, как при создании. Вместо ID поставщика
можно передать null.

Пример ответа, код 200:

```json
{
  "message": "Товар обновлён.",
  "product": {
    "id": 4,
    "sku": "TEST-001",
    "barcode": "1234567890123",
    "name": "Test Product",
    "unit": "pcs",
    "min_quantity": 3,
    "supplier_id": 1
  }
}
```

### Список поставщиков

GET /api/suppliers

Пример ответа, код 200:

```json
{
  "suppliers": [
    {
      "id": 1,
      "name": "ООО «ТехноСнаб»",
      "contact_name": "Петров А.С.",
      "phone": "+7 (900) 111-22-33",
      "email": "info@tehnosnab.example"
    }
  ]
}
```

### Создание поставщика

POST /api/suppliers

Пример запроса:

```json
{
  "name": "Office Supplies",
  "contact_name": "Alex",
  "phone": "123",
  "email": "office@example.com"
}
```

Пример ответа, код 201:

```json
{
  "message": "Поставщик добавлен.",
  "supplier": {
    "id": 2,
    "name": "Office Supplies",
    "contact_name": "Alex",
    "phone": "123",
    "email": "office@example.com"
  }
}
```

### Изменение поставщика

PUT /api/suppliers/{id}

Поле name обязательно. Остальные поля можно не передавать
или указать null.

Пример ответа, код 200:

```json
{
  "message": "Поставщик обновлён.",
  "supplier": {
    "id": 2,
    "name": "Office Supplies",
    "contact_name": "Alex",
    "phone": "123",
    "email": "office@example.com"
  }
}
```

## Остатки

GET /api/warehouses/{id}/stock

Пример ответа, код 200:

```json
{
  "warehouse_id": 1,
  "stock": [
    {
      "product_id": 1,
      "sku": "A-001",
      "name": "Кабель USB-C 1м",
      "unit": "шт",
      "min_quantity": 5,
      "quantity": 0,
      "is_below_minimum": 1
    }
  ]
}
```

Поле is_below_minimum равно 1, если остаток меньше
установленного минимума.

## Складские операции

POST /api/operations

Можно передать от 1 до 50 разных товаров. Количество должно
быть положительным целым числом.

Для кладовщика проверяется доступ ко всем складам,
участвующим в операции.

### Поступление

```json
{
  "operation_type": "receipt",
  "warehouse_to_id": 1,
  "items": [
    {"product_id": 1, "quantity": 10}
  ]
}
```

### Перемещение

```json
{
  "operation_type": "transfer",
  "warehouse_from_id": 1,
  "warehouse_to_id": 2,
  "items": [
    {"product_id": 1, "quantity": 4}
  ]
}
```

Склады отправления и назначения должны различаться.

### Списание

```json
{
  "operation_type": "write_off",
  "warehouse_from_id": 2,
  "items": [
    {"product_id": 1, "quantity": 2}
  ]
}
```

Пример ответа на операцию, код 201:

```json
{
  "message": "Операция проведена.",
  "operation_id": 1,
  "operation_type": "receipt"
}
```

Если товара недостаточно, возвращается код 409.

### Отмена операции

POST /api/operations/{id}/reverse

Тело запроса не требуется. Доступно только администратору.
Создаётся отдельная корректирующая операция.

Пример ответа, код 201:

```json
{
  "message": "Корректировка проведена.",
  "correction_id": 2,
  "correction_of_id": 1
}
```

Повторная отмена или недостаток товара для отмены — код 409.
Отменять корректирующие операции этим методом нельзя.

## Инвентаризация

### Создание

POST /api/inventories

Пример запроса:

```json
{
  "warehouse_id": 1,
  "items": [
    {"product_id": 1, "actual_quantity": 5},
    {"product_id": 2, "actual_quantity": 0}
  ]
}
```

Пример ответа, код 201:

```json
{
  "message": "Инвентаризация сохранена.",
  "inventory_id": 1,
  "warehouse_id": 1,
  "status": "confirmed",
  "items": [
    {
      "product_id": 1,
      "book_quantity": 6,
      "actual_quantity": 5,
      "difference": -1
    },
    {
      "product_id": 2,
      "book_quantity": 0,
      "actual_quantity": 0,
      "difference": 0
    }
  ]
}
```

Расхождение — это фактический остаток минус учётный.
Инвентаризация сразу сохраняется как подтверждённая,
но автоматически не изменяет остатки.

### Получение инвентаризации

GET /api/inventories/{id}

Пример ответа, код 200:

```json
{
  "inventory": {
    "id": 1,
    "warehouse_id": 1,
    "created_by": 1,
    "status": "confirmed",
    "created_at": "2026-01-01 12:00:00",
    "confirmed_at": "2026-01-01 12:00:00"
  },
  "items": [
    {
      "product_id": 1,
      "sku": "A-001",
      "product_name": "Кабель USB-C 1м",
      "unit": "шт",
      "book_quantity": 6,
      "actual_quantity": 5,
      "difference": -1
    }
  ]
}
```

## Отчёт по движениям

GET /api/warehouses/{id}/movements

Пример ответа, код 200:

```json
{
  "warehouse_id": 1,
  "movements": [
    {
      "movement_id": 1,
      "created_at": "2026-01-01 12:00:00",
      "operation_id": 1,
      "operation_type": "receipt",
      "product_id": 1,
      "sku": "A-001",
      "product_name": "Кабель USB-C 1м",
      "unit": "шт",
      "quantity_change": 10
    }
  ]
}
```

Возвращается не более 100 последних движений.

При чтении данных отдельные числовые поля могут прийти
строками в зависимости от настроек PDO.

## Коды ошибок

Пример ответа с ошибкой:

```json
{"error":"Недостаточно товара на складе."}
```

- 400 — неправильный JSON или некорректные данные.
- 401 — нет действующей сессии или неверный логин и пароль.
- 403 — нет прав или доступа к складу.
- 404 — адрес, метод или объект не найден.
- 409 — конфликт, например недостаточный остаток.
- 415 — не указан Content-Type: application/json.
- 422 — ошибка проверки полей.
- 500 — внутренняя ошибка сервера или базы данных.

## Подготовка тестовых пользователей

Файл database/seed.sql создаёт роли, склады, товары,
поставщика и нулевые остатки. Пользователей он не создаёт.

Для новой локальной базы можно зарегистрировать два
тестовых аккаунта. Команды выполняются в PowerShell
из папки проекта, пока сервер PHP запущен в другом терминале.

```powershell
'{"full_name":"Test Admin","email":"admin@example.com","password":"TestPass123!"}' | Set-Content -Encoding ASCII req.json
curl.exe -i -H "Content-Type: application/json" --data-binary "@req.json" http://127.0.0.1:8080/api/register

'{"full_name":"Test Storekeeper","email":"test@example.com","password":"TestPass123!"}' | Set-Content -Encoding ASCII req.json
curl.exe -i -H "Content-Type: application/json" --data-binary "@req.json" http://127.0.0.1:8080/api/register
```

Пароль в примере вымышленный и предназначен только для
локальной учебной базы. Регистрацию выполнять один раз.

Затем в phpMyAdmin, в базе warehouse_practice на вкладке SQL,
назначить роль администратора и доступ кладовщику к складу А:

```sql
UPDATE users
SET role_id = (SELECT id FROM roles WHERE code = 'admin')
WHERE email = 'admin@example.com';

INSERT INTO user_warehouses (user_id, warehouse_id)
SELECT users.id, warehouses.id
FROM users CROSS JOIN warehouses
WHERE users.email = 'test@example.com'
  AND warehouses.name = 'Склад А';
```

Назначение склада также выполняется один раз. Если пользователи
уже созданы, повторно регистрировать их не нужно.

## Проверочные запросы

Следующий сценарий рассчитан на новую базу после импорта seed.
Он изменяет данные, поэтому на уже заполненной базе не нужно
выполнять его повторно без проверки текущих остатков.

Перед запуском нужно убедиться, что ID склада А — 1,
склада Б — 2, а кабеля — 1. Если ID другие, изменить их
в запросах. Каждую операцию отправлять один раз.

Вход администратора и сохранение cookie:

```powershell
'{"email":"admin@example.com","password":"TestPass123!"}' | Set-Content -Encoding ASCII req.json
curl.exe -i -c cookies.txt -H "Content-Type: application/json" --data-binary "@req.json" http://127.0.0.1:8080/api/login
```

Поступление 10 единиц на склад А:

```powershell
'{"operation_type":"receipt","warehouse_to_id":1,"items":[{"product_id":1,"quantity":10}]}' | Set-Content -Encoding ASCII req.json
curl.exe -i -b cookies.txt -H "Content-Type: application/json" --data-binary "@req.json" http://127.0.0.1:8080/api/operations
```

Перемещение 4 единиц на склад Б:

```powershell
'{"operation_type":"transfer","warehouse_from_id":1,"warehouse_to_id":2,"items":[{"product_id":1,"quantity":4}]}' | Set-Content -Encoding ASCII req.json
curl.exe -i -b cookies.txt -H "Content-Type: application/json" --data-binary "@req.json" http://127.0.0.1:8080/api/operations
```

Списание 2 единиц со склада Б:

```powershell
'{"operation_type":"write_off","warehouse_from_id":2,"items":[{"product_id":1,"quantity":2}]}' | Set-Content -Encoding ASCII req.json
curl.exe -i -b cookies.txt -H "Content-Type: application/json" --data-binary "@req.json" http://127.0.0.1:8080/api/operations
```

Проверка остатков и движений:

```powershell
curl.exe -i -b cookies.txt http://127.0.0.1:8080/api/warehouses/1/stock
curl.exe -i -b cookies.txt http://127.0.0.1:8080/api/warehouses/2/stock
curl.exe -i -b cookies.txt http://127.0.0.1:8080/api/warehouses/1/movements
curl.exe -i -b cookies.txt http://127.0.0.1:8080/api/warehouses/2/movements
```

Ожидаемые остатки кабеля: склад А — 6, склад Б — 2.
Движения: склад А — +10 и -4, склад Б — +4 и -2.

Попытка списать 3 единицы со склада Б:

```powershell
'{"operation_type":"write_off","warehouse_from_id":2,"items":[{"product_id":1,"quantity":3}]}' | Set-Content -Encoding ASCII req.json
curl.exe -i -b cookies.txt -H "Content-Type: application/json" --data-binary "@req.json" http://127.0.0.1:8080/api/operations
```

Ожидается код 409. Остатки и количество записей операций,
позиций и движений должны остаться без изменений.

Файлы req.json и cookies.txt нужны только для локальной
проверки. Не добавлять их в Git. После проверки их можно удалить.

## Результаты локальной проверки

- Поступление, перемещение и списание выполнены успешно.
- Итоговые остатки кабеля: склад А — 6, склад Б — 2.
- Попытка списать больше доступного вернула 409.
- Проверены права администратора и кладовщика.
- Два параллельных списания: одно успешно, второе — 409.
- Инвентаризация показала расхождение -1 для кабеля.
- Проверена корректировка поступления и отказ при повторной отмене.
- Проверен отказ отмены при недостаточном остатке.
- Проверен отказ перемещения, когда одной позиции недостаточно.

Эти результаты относятся к ранее выполненным ручным проверкам.
Сам документ автоматически тесты не запускает.

## Известные ограничения

- Ошибка после частичной записи перемещения отдельно не проверена.
- Триггеры защищают историю от изменения и удаления, но прямой
  доступ к базе всё ещё позволяет обойти часть защиты.
- Настройки предназначены только для локального учебного запуска.
- Инвентаризация не меняет остатки автоматически.
- Страницы сайта пока не подключены к API.


## Отключение товаров и удаление поставщиков

Изменять статус товара и удалять поставщиков может только
администратор. Кладовщик получает код 403.

### Отключение и включение товара

PUT /api/products/{id}

При изменении товара можно передать поле is_active:

- 1 — товар активен;
- 0 — товар отключён.

Если поле не передано, текущий статус не меняется. Поле должно
быть числом 0 или 1; другое значение вызывает ошибку 422.
Остальные поля товара передаются так же, как при обычном PUT.

Пример тела запроса для отключения тестового товара:

```json
{
  "sku": "TEST-001",
  "barcode": "1234567890123",
  "name": "Test Product",
  "unit": "pcs",
  "min_quantity": 3,
  "supplier_id": null,
  "is_active": 0
}
```

Это пример для отдельного тестового товара. При изменении
существующего товара нужно передавать его действительные поля:
PUT изменяет не только статус.

### Архивирование товара

DELETE /api/products/{id}

Товар не удаляется из базы: метод устанавливает is_active = 0.
Остатки, позиции операций и история движений сохраняются.

Пример ответа, код 200:

```json
{
  "message": "Товар отключён. История сохранена.",
  "product_id": 4,
  "is_active": 0
}
```

Новые складские операции с отключённым товаром запрещены — 409.
Корректировка старой операции с отключённым товаром также
недоступна, пока товар не включён обратно через PUT.

### Удаление поставщика

DELETE /api/suppliers/{id}

Если к поставщику не привязаны товары, он удаляется.

Пример ответа, код 200:

```json
{
  "message": "Поставщик удалён.",
  "supplier_id": 4
}
```

Если к поставщику привязан товар, возвращается 409.
Несуществующий товар или поставщик — 404.
Без входа возвращается 401, без прав администратора — 403.

### Проверочные запросы

Ниже используются переменные PowerShell из тестового сценария:

- $adminSession — сессия администратора;
- $clerkSession — сессия кладовщика;
- $productId — ID отдельного тестового товара;
- $supplierId — ID поставщика, связанного с этим товаром;
- $receiptId — ID поступления тестового товара;
- $receiptBody — JSON поступления;
- $disableBody — полные поля тестового товара с is_active = 0.

Сессии получают через POST /api/login. Для подготовки отдельных
тестовых записей используются POST /api/suppliers,
POST /api/products и POST /api/operations, описанные выше.
Проверки изменяют тестовую базу, поэтому не следует использовать
для них рабочие товары и поставщиков.

Отказ кладовщику:

```powershell
Invoke-RestMethod -Method Delete -Uri "http://127.0.0.1:8080/api/products/$productId" -WebSession $clerkSession
Invoke-RestMethod -Method Put -Uri "http://127.0.0.1:8080/api/products/$productId" -ContentType "application/json" -Body $disableBody -WebSession $clerkSession
Invoke-RestMethod -Method Delete -Uri "http://127.0.0.1:8080/api/suppliers/$supplierId" -WebSession $clerkSession
```

Ожидается 403 для каждого запроса. PowerShell показывает ответы
с ошибкой красным текстом.

Отключение товара администратором:

```powershell
Invoke-RestMethod -Method Put -Uri "http://127.0.0.1:8080/api/products/$productId" -ContentType "application/json" -Body $disableBody -WebSession $adminSession

$products = Invoke-RestMethod -Uri "http://127.0.0.1:8080/api/products" -WebSession $adminSession
$products.products | Where-Object { $_.id -eq $productId } | Select-Object id, sku, is_active
```

Ожидается успешное изменение и is_active = 0.

Проверка запрета новой операции и сохранности старой истории:

```powershell
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8080/api/operations" -ContentType "application/json" -Body $receiptBody -WebSession $adminSession

$report = Invoke-RestMethod -Uri "http://127.0.0.1:8080/api/warehouses/1/movements" -WebSession $adminSession
$report.movements | Where-Object { $_.operation_id -eq $receiptId } | Select-Object operation_id, product_id, quantity_change
```

Новая операция должна получить 409, а старое движение —
остаться в отчёте.

Архивирование товара через DELETE:

```powershell
Invoke-RestMethod -Method Delete -Uri "http://127.0.0.1:8080/api/products/$productId" -WebSession $adminSession
```

Ожидается 200; товар остаётся в базе с is_active = 0.

Удаление связанного поставщика:

```powershell
Invoke-RestMethod -Method Delete -Uri "http://127.0.0.1:8080/api/suppliers/$supplierId" -WebSession $adminSession
```

Ожидается 409. Для проверки успешного удаления нужно создать
другого поставщика без товаров и передать его ID: ожидается 200.


Дополнение к работе с поставщиком товара:

- GET /api/products возвращает supplier_id и supplier_name.
- При PUT /api/products/{id}, если supplier_id не передан,
  текущая связь с поставщиком сохраняется.
- Если явно передать supplier_id: null, связь удаляется.