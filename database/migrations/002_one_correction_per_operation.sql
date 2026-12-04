USE warehouse_practice;

ALTER TABLE operations
    ADD CONSTRAINT uq_operations_correction_of
    UNIQUE (correction_of_id);