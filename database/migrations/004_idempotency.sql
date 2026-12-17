USE warehouse_practice;

CREATE TABLE operation_requests (
    request_key CHAR(32)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    user_id INT UNSIGNED NOT NULL,

    request_hash CHAR(64)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    operation_id INT UNSIGNED NULL,

    response_status SMALLINT UNSIGNED NULL,
    response_json LONGTEXT NULL,

    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME NULL,

    PRIMARY KEY (request_key),

    CONSTRAINT fk_operation_requests_user
        FOREIGN KEY (user_id)
        REFERENCES users (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_operation_requests_operation
        FOREIGN KEY (operation_id)
        REFERENCES operations (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;