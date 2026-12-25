-- AlphaStock index store: allow the methodology v4.0 index ids.
-- Apply with: psql "$SUPABASE_DB_URL" -f db/migrations/0005_index_ids_v4.sql
--
-- v4.0 (docs/design/alphastock-index-model.md) computes three indices:
-- AS-100 (Large-Cap 100), AS-MCG100 (Mixed-Cap-Growth), AS-MCB100
-- (Mixed-Cap-Balanced). Migration 0003 only allowed 'AS-100' and 'AS-MC100',
-- so every v4 publish failed its CHECK and rolled back.
--
-- AS-100 changed meaning in v4.0 (v3.0: the Mixed universe; v4.0: the
-- Large-Cap 100). index_levels is append-only, so rows written under the old
-- meaning could never be corrected and would splice two different series
-- under one id. This migration therefore refuses to run unless index_levels
-- is empty (confirmed empty by A7 on 2026-12-25). If it ever is not, stop and
-- choose distinct ids or a versioned key instead of forcing this through.

BEGIN;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM index_levels) THEN
        RAISE EXCEPTION
            'index_levels is not empty: v3.0 AS-100 rows would collide with v4.0 AS-100. '
            'Choose distinct ids or a versioned key before widening the index_id check.';
    END IF;
END
$$;

ALTER TABLE index_levels DROP CONSTRAINT index_levels_index_id_check;

ALTER TABLE index_levels
    ADD CONSTRAINT index_levels_index_id_check
    CHECK (index_id IN ('AS-100', 'AS-MCG100', 'AS-MCB100'));

COMMIT;
