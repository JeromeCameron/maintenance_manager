-- Migration: photos and files on work orders, issues, machines and invoices
-- Only adds a table: existing records aren't touched, and the previous version of the app
-- ignores it. Safe to run more than once. Run this BEFORE restarting the API on the new code.
-- The files are kept in the database so the database backup includes them.

BEGIN;

CREATE TABLE IF NOT EXISTS attachment (
    id            SERIAL    PRIMARY KEY,
    file_name     VARCHAR   NOT NULL,
    content_type  VARCHAR   NOT NULL,
    size          INTEGER   NOT NULL,
    data          BYTEA     NOT NULL,
    thumbnail     BYTEA,                -- small JPEG, photos only
    uploaded_at   TIMESTAMP NOT NULL,
    uploaded_by   INTEGER   REFERENCES "user"(id) ON DELETE SET NULL,

    -- The one record it belongs to. Deleting that record deletes its files.
    work_order_id INTEGER   REFERENCES workorder(work_order_id) ON DELETE CASCADE,
    issue_id      INTEGER   REFERENCES issue(id) ON DELETE CASCADE,
    asset_id      VARCHAR   REFERENCES asset(asset_id) ON DELETE CASCADE,
    invoice_id    INTEGER   REFERENCES invoice(id) ON DELETE CASCADE,

    CONSTRAINT ck_attachment_one_owner CHECK (
        (CASE WHEN work_order_id IS NULL THEN 0 ELSE 1 END)
      + (CASE WHEN issue_id IS NULL THEN 0 ELSE 1 END)
      + (CASE WHEN asset_id IS NULL THEN 0 ELSE 1 END)
      + (CASE WHEN invoice_id IS NULL THEN 0 ELSE 1 END) = 1
    )
);

-- Photos and PDFs are already compressed, so don't spend time compressing them again.
ALTER TABLE attachment ALTER COLUMN data SET STORAGE EXTERNAL;

CREATE INDEX IF NOT EXISTS ix_attachment_work_order_id ON attachment (work_order_id);
CREATE INDEX IF NOT EXISTS ix_attachment_issue_id ON attachment (issue_id);
CREATE INDEX IF NOT EXISTS ix_attachment_asset_id ON attachment (asset_id);
CREATE INDEX IF NOT EXISTS ix_attachment_invoice_id ON attachment (invoice_id);

COMMIT;
