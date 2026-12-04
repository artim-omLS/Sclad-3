USE warehouse_practice;

DELIMITER $$

CREATE TRIGGER trg_history_items_insert
BEFORE INSERT ON operation_items
FOR EACH ROW
BEGIN
    DECLARE operation_status VARCHAR(20) DEFAULT NULL;

    SELECT status
    INTO operation_status
    FROM operations
    WHERE id = NEW.operation_id
    FOR UPDATE;

    IF operation_status = 'posted' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Cannot add an item to a posted operation';
    END IF;
END$$

CREATE TRIGGER trg_history_movements_insert
BEFORE INSERT ON stock_movements
FOR EACH ROW
BEGIN
    DECLARE operation_status VARCHAR(20) DEFAULT NULL;

    SELECT operations.status
    INTO operation_status
    FROM operation_items
    JOIN operations ON operations.id = operation_items.operation_id
    WHERE operation_items.id = NEW.operation_item_id
    FOR UPDATE;

    IF operation_status = 'posted' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Cannot add a movement to a posted operation';
    END IF;
END$$

DELIMITER ;
