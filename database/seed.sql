USE warehouse_practice;



INSERT INTO roles (code, name)
VALUES
    ('admin', 'Администратор'),
    ('storekeeper', 'Кладовщик');



INSERT INTO warehouses (name, address)
VALUES
    ('Склад А', 'ул. Складская, 1'),
    ('Склад Б', 'ул. Складская, 2'),
    ('Склад В', 'ул. Архивная, 5');



INSERT INTO suppliers (name, contact_name, phone, email)
VALUES (
    'ООО «ТехноСнаб»',
    'Петров А.С.',
    '+7 (900) 111-22-33',
    'info@tehnosnab.example'
);



INSERT INTO products (
    supplier_id,
    sku,
    barcode,
    name,
    unit,
    min_quantity
)
SELECT
    id,
    'A-001',
    '4600001000011',
    'Кабель USB-C 1м',
    'шт',
    5
FROM suppliers
WHERE name = 'ООО «ТехноСнаб»';

INSERT INTO products (
    supplier_id,
    sku,
    barcode,
    name,
    unit,
    min_quantity
)
SELECT
    id,
    'A-002',
    '4600001000028',
    'Мышь беспроводная',
    'шт',
    3
FROM suppliers
WHERE name = 'ООО «ТехноСнаб»';

INSERT INTO products (
    supplier_id,
    sku,
    barcode,
    name,
    unit,
    min_quantity
)
SELECT
    id,
    'C-101',
    '4600001001018',
    'SSD 500 ГБ',
    'шт',
    2
FROM suppliers
WHERE name = 'ООО «ТехноСнаб»';



INSERT INTO stock_balances (warehouse_id, product_id, quantity)
SELECT warehouses.id, products.id, 0
FROM warehouses
CROSS JOIN products;