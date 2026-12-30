-- Migration: work order assignment, and work orders raised automatically from PM schedules
-- Only adds columns, indexes and a table: existing rows keep working unchanged, and the
-- previous version of the app ignores all of it. Safe to run more than once.
-- Run this BEFORE restarting the API on the new code.

BEGIN;

-- The one task that is a work order's assignment. Other tasks linked to a work order
-- stay ordinary follow-ups.
ALTER TABLE task
    ADD COLUMN IF NOT EXISTS is_wo_assignment BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_task_wo_assignment
    ON task (work_order_id) WHERE is_wo_assignment;

-- pm_due_date: the PM due date a work order was raised for, so it isn't raised twice.
-- auto_created: raised by the app rather than by a person.
ALTER TABLE workorder
    ADD COLUMN IF NOT EXISTS pm_due_date DATE,
    ADD COLUMN IF NOT EXISTS auto_created BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_workorder_auto_pm
    ON workorder (asset_pm_id, pm_due_date) WHERE auto_created;

-- App-wide settings, such as whether PM work orders are raised automatically.
CREATE TABLE IF NOT EXISTS appsetting (
    key   VARCHAR PRIMARY KEY,
    value VARCHAR NOT NULL
);

COMMIT;
