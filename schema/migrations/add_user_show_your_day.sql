-- Migration: choose who sees "Your day"
-- Only adds a column, switched on for everyone. The previous version of the app ignores it.
-- Safe to run more than once: it doesn't change anyone's setting.
-- Run this BEFORE restarting the API on the new code: without the column, nobody can sign in.

BEGIN;

ALTER TABLE "user"
    ADD COLUMN IF NOT EXISTS show_your_day BOOLEAN NOT NULL DEFAULT TRUE;

COMMIT;
