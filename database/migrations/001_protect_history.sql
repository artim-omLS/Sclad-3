USE warehouse_practice;

DELIMITER $$


CREATE TRIGGER trg_history_operations_update
BEFORE UPDATE ON operations
FOR EACH ROW
BEGIN
    IF OLD.status = 'posted' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Posted operation cannot be changed';
    END IF;
END$$


CREATE TRIGGER trg_history_operations_delete
BEFORE DELETE ON operations
FOR EACH ROW
BEGIN
    IF OLD.status = 'posted' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Posted operation cannot be deleted';
    END IF;
END$$


CREATE TRIGGER trg_history_items_update
BEFORE UPDATE ON operation_items
FOR EACH ROW
BEGIN
    IF EXISTS (
        SELECT 1
        FROM operations
        WHERE id = OLD.operation_id AND status = 'posted'
    ) OR EXISTS (
        SELECT 1
        FROM operations
        WHERE id = NEW.operation_id AND status = 'posted'
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Posted operation item cannot be changed';
    END IF;
END$$


CREATE TRIGGER trg_history_items_delete
BEFORE DELETE ON operation_items
FOR EACH ROW
BEGIN
    IF EXISTS (
        SELECT 1
        FROM operations
        WHERE id = OLD.operation_id AND status = 'posted'
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Posted operation item cannot be deleted';
    END IF;
END$$


CREATE TRIGGER trg_history_movements_update
BEFORE UPDATE ON stock_movements
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Stock movement cannot be changed';
END$$

CREATE TRIGGER trg_history_movements_delete
BEFORE DELETE ON stock_movements
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Stock movement cannot be deleted';
END$$

DELIMITER ;