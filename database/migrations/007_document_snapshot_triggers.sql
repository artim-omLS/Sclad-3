USE warehouse_practice;


CREATE TRIGGER trg_snapshot_operation
AFTER UPDATE ON operations
FOR EACH ROW
INSERT INTO operation_snapshots (
    operation_id,
    warehouse_from_name,
    warehouse_to_name,
    snapshot_origin
)
SELECT
    NEW.id,
    (SELECT name FROM warehouses WHERE id = NEW.warehouse_from_id),
    (SELECT name FROM warehouses WHERE id = NEW.warehouse_to_id),
    'document'
WHERE OLD.status = 'draft' AND NEW.status = 'posted';


CREATE TRIGGER trg_snapshot_operation_items
AFTER UPDATE ON operations
FOR EACH ROW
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
    'document'
FROM operation_items AS oi
JOIN products AS p ON p.id = oi.product_id
WHERE oi.operation_id = NEW.id
  AND OLD.status = 'draft'
  AND NEW.status = 'posted';


CREATE TRIGGER trg_snapshot_inventory
AFTER INSERT ON inventories
FOR EACH ROW
INSERT INTO inventory_snapshots (
    inventory_id,
    warehouse_name,
    snapshot_origin
)
SELECT
    NEW.id,
    w.name,
    'document'
FROM warehouses AS w
WHERE w.id = NEW.warehouse_id
  AND NEW.status = 'confirmed';


CREATE TRIGGER trg_snapshot_inventory_item
AFTER INSERT ON inventory_items
FOR EACH ROW
INSERT INTO inventory_item_snapshots (
    inventory_item_id,
    sku,
    product_name,
    unit,
    snapshot_origin
)
SELECT
    NEW.id,
    p.sku,
    p.name,
    p.unit,
    'document'
FROM products AS p
JOIN inventories AS i ON i.id = NEW.inventory_id
WHERE p.id = NEW.product_id
  AND i.status = 'confirmed';