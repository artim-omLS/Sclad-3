USE warehouse_practice;

ALTER TABLE stock_balances
ADD COLUMN `version` BIGINT UNSIGNED NOT NULL DEFAULT 0;

CREATE TRIGGER trg_stock_balance_version
BEFORE UPDATE ON stock_balances
FOR EACH ROW
SET NEW.`version` = IF(
    NEW.quantity <> OLD.quantity,
    OLD.`version` + 1,
    OLD.`version`
);