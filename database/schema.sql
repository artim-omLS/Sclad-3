USE warehouse_practice;


CREATE TABLE roles (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(30) NOT NULL,
    name VARCHAR(100) NOT NULL,

    CONSTRAINT uq_roles_code UNIQUE (code)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;



CREATE TABLE users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    role_id INT UNSIGNED NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(190) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    is_active TINYINT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT uq_users_email UNIQUE (email),

    CONSTRAINT chk_users_active
        CHECK (is_active IN (0, 1)),

    CONSTRAINT fk_users_role
        FOREIGN KEY (role_id)
        REFERENCES roles (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;


CREATE TABLE warehouses (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    address VARCHAR(255) NOT NULL,
    is_active TINYINT UNSIGNED NOT NULL DEFAULT 1,

    CONSTRAINT uq_warehouses_name UNIQUE (name),

    CONSTRAINT chk_warehouses_active
        CHECK (is_active IN (0, 1))
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;


CREATE TABLE user_warehouses (
    user_id INT UNSIGNED NOT NULL,
    warehouse_id INT UNSIGNED NOT NULL,

    PRIMARY KEY (user_id, warehouse_id),

    CONSTRAINT fk_user_warehouses_user
        FOREIGN KEY (user_id)
        REFERENCES users (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_user_warehouses_warehouse
        FOREIGN KEY (warehouse_id)
        REFERENCES warehouses (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;


CREATE TABLE suppliers (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    contact_name VARCHAR(150) NULL,
    phone VARCHAR(40) NULL,
    email VARCHAR(190) NULL,

    CONSTRAINT uq_suppliers_name UNIQUE (name)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;



CREATE TABLE products (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    supplier_id INT UNSIGNED NULL,
    sku VARCHAR(50) NOT NULL,
    barcode VARCHAR(50) NOT NULL,
    name VARCHAR(150) NOT NULL,
    unit VARCHAR(30) NOT NULL,
    min_quantity INT UNSIGNED NOT NULL DEFAULT 0,
    is_active TINYINT UNSIGNED NOT NULL DEFAULT 1,

    CONSTRAINT uq_products_sku UNIQUE (sku),
    CONSTRAINT uq_products_barcode UNIQUE (barcode),

    CONSTRAINT chk_products_active
        CHECK (is_active IN (0, 1)),

    CONSTRAINT fk_products_supplier
        FOREIGN KEY (supplier_id)
        REFERENCES suppliers (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;



CREATE TABLE stock_balances (
    warehouse_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL DEFAULT 0,

    PRIMARY KEY (warehouse_id, product_id),

    CONSTRAINT fk_balances_warehouse
        FOREIGN KEY (warehouse_id)
        REFERENCES warehouses (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_balances_product
        FOREIGN KEY (product_id)
        REFERENCES products (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;



CREATE TABLE operations (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    operation_type ENUM(
        'receipt',
        'write_off',
        'transfer',
        'adjustment'
    ) NOT NULL,

    status ENUM('draft', 'posted') NOT NULL DEFAULT 'draft',

    warehouse_from_id INT UNSIGNED NULL,
    warehouse_to_id INT UNSIGNED NULL,

    created_by INT UNSIGNED NOT NULL,

    correction_of_id INT UNSIGNED NULL,

    comment TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    posted_at DATETIME NULL,

    INDEX idx_operations_created_at (created_at),
    INDEX idx_operations_type (operation_type),

    CONSTRAINT fk_operations_warehouse_from
        FOREIGN KEY (warehouse_from_id)
        REFERENCES warehouses (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_operations_warehouse_to
        FOREIGN KEY (warehouse_to_id)
        REFERENCES warehouses (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_operations_user
        FOREIGN KEY (created_by)
        REFERENCES users (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_operations_correction
        FOREIGN KEY (correction_of_id)
        REFERENCES operations (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;



CREATE TABLE operation_items (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    operation_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,

    CONSTRAINT uq_operation_product
        UNIQUE (operation_id, product_id),

    CONSTRAINT chk_operation_item_quantity
        CHECK (quantity > 0),

    CONSTRAINT fk_operation_items_operation
        FOREIGN KEY (operation_id)
        REFERENCES operations (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_operation_items_product
        FOREIGN KEY (product_id)
        REFERENCES products (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;



CREATE TABLE stock_movements (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    operation_item_id INT UNSIGNED NOT NULL,
    warehouse_id INT UNSIGNED NOT NULL,

    quantity_change INT NOT NULL,

    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_movements_warehouse_date (warehouse_id, created_at),

    CONSTRAINT chk_movement_nonzero
        CHECK (quantity_change <> 0),

    CONSTRAINT fk_movements_operation_item
        FOREIGN KEY (operation_item_id)
        REFERENCES operation_items (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_movements_warehouse
        FOREIGN KEY (warehouse_id)
        REFERENCES warehouses (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;



CREATE TABLE inventories (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    warehouse_id INT UNSIGNED NOT NULL,
    created_by INT UNSIGNED NOT NULL,
    status ENUM('draft', 'confirmed') NOT NULL DEFAULT 'draft',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    confirmed_at DATETIME NULL,

    INDEX idx_inventories_warehouse (warehouse_id),

    CONSTRAINT fk_inventories_warehouse
        FOREIGN KEY (warehouse_id)
        REFERENCES warehouses (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_inventories_user
        FOREIGN KEY (created_by)
        REFERENCES users (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;



CREATE TABLE inventory_items (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    inventory_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    book_quantity INT UNSIGNED NOT NULL,
    actual_quantity INT UNSIGNED NOT NULL,

    CONSTRAINT uq_inventory_product
        UNIQUE (inventory_id, product_id),

    CONSTRAINT fk_inventory_items_inventory
        FOREIGN KEY (inventory_id)
        REFERENCES inventories (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_inventory_items_product
        FOREIGN KEY (product_id)
        REFERENCES products (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;