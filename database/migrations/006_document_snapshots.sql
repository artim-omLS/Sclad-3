USE warehouse_practice;

CREATE TABLE operation_snapshots (
    operation_id INT UNSIGNED NOT NULL,
    warehouse_from_name VARCHAR(100) NULL,
    warehouse_to_name VARCHAR(100) NULL,

    snapshot_origin ENUM('migration', 'document') NOT NULL,

    PRIMARY KEY (operation_id),

    CONSTRAINT fk_snapshot_operation
        FOREIGN KEY (operation_id)
        REFERENCES operations (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;


CREATE TABLE operation_item_snapshots (
    operation_item_id INT UNSIGNED NOT NULL,
    sku VARCHAR(50) NOT NULL,
    product_name VARCHAR(150) NOT NULL,
    unit VARCHAR(30) NOT NULL,
    snapshot_origin ENUM('migration', 'document') NOT NULL,

    PRIMARY KEY (operation_item_id),

    CONSTRAINT fk_snapshot_operation_item
        FOREIGN KEY (operation_item_id)
        REFERENCES operation_items (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;


CREATE TABLE inventory_snapshots (
    inventory_id INT UNSIGNED NOT NULL,
    warehouse_name VARCHAR(100) NOT NULL,
    snapshot_origin ENUM('migration', 'document') NOT NULL,

    PRIMARY KEY (inventory_id),

    CONSTRAINT fk_snapshot_inventory
        FOREIGN KEY (inventory_id)
        REFERENCES inventories (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;


CREATE TABLE inventory_item_snapshots (
    inventory_item_id INT UNSIGNED NOT NULL,
    sku VARCHAR(50) NOT NULL,
    product_name VARCHAR(150) NOT NULL,
    unit VARCHAR(30) NOT NULL,
    snapshot_origin ENUM('migration', 'document') NOT NULL,

    PRIMARY KEY (inventory_item_id),

    CONSTRAINT fk_snapshot_inventory_item
        FOREIGN KEY (inventory_item_id)
        REFERENCES inventory_items (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;


START TRANSACTION;

INSERT INTO operation_snapshots (
    operation_id,
    warehouse_from_name,
    warehouse_to_name,
    snapshot_origin
)
SELECT
    o.id,
    wf.name,
    wt.name,
    'migration'
FROM operations AS o
LEFT JOIN warehouses AS wf
    ON wf.id = o.warehouse_from_id
LEFT JOIN warehouses AS wt
    ON wt.id = o.warehouse_to_id
WHERE o.status = 'posted';


INSERT INTO operation_item_snapshots (
    operation_item_id,
    sku,
    product_name,
    unit,
    snapshot_origin
)
SELECT
    oi.id,
    p.sku,
    p.name,
    p.unit,
    'migration'
FROM operation_items AS oi
JOIN operations AS o
    ON o.id = oi.operation_id
JOIN products AS p
    ON p.id = oi.product_id
WHERE o.status = 'posted';


INSERT INTO inventory_snapshots (
    inventory_id,
    warehouse_name,
    snapshot_origin
)
SELECT
    i.id,
    w.name,
    'migration'
FROM inventories AS i
JOIN warehouses AS w
    ON w.id = i.warehouse_id
WHERE i.status = 'confirmed';


INSERT INTO inventory_item_snapshots (
    inventory_item_id,
    sku,
    product_name,
    unit,
    snapshot_origin
)
SELECT
    ii.id,
    p.sku,
    p.name,
    p.unit,
    'migration'
FROM inventory_items AS ii
JOIN inventories AS i
    ON i.id = ii.inventory_id
JOIN products AS p
    ON p.id = ii.product_id
WHERE i.status = 'confirmed';

COMMIT;