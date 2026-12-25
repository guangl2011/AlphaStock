"""Static migration/RLS checks — no live database.

CI runs these without Supabase or a Postgres container: the assertions read the
migration SQL directly and verify the contract that matters for the signal store
(tables exist, append-only is enforced, RLS denies anon writes). Applying the
migrations to a real database is a deployment step documented in the README.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[3]
MIGRATIONS_DIR = REPO_ROOT / "db" / "migrations"

EXPECTED_TABLES = ("signals", "companies", "attestations", "source_health", "alert_history")


def load_migration(filename: str) -> str:
    path = MIGRATIONS_DIR / filename
    assert path.exists(), f"missing migration: {path}"
    return path.read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def schema_sql() -> str:
    return load_migration("0001_signal_store.sql")


def table_block(sql: str, table: str) -> str:
    match = re.search(rf"CREATE TABLE {re.escape(table)} \((.*?)\);", sql, re.DOTALL)
    assert match, f"CREATE TABLE {table} not found"
    return match.group(1)


def test_migrations_exist_in_order() -> None:
    files = sorted(MIGRATIONS_DIR.glob("*.sql"))
    assert [p.name for p in files][0] == "0001_signal_store.sql"
    prefixes = [int(p.name.split("_", 1)[0]) for p in files]
    assert prefixes == sorted(prefixes) and len(prefixes) == len(set(prefixes))


def test_all_expected_tables_created(schema_sql: str) -> None:
    for table in EXPECTED_TABLES:
        table_block(schema_sql, table)  # asserts inside


def test_signals_is_append_only(schema_sql: str) -> None:
    assert re.search(r"BEFORE UPDATE ON signals\b", schema_sql)
    assert re.search(r"BEFORE DELETE ON signals\b", schema_sql)
    trigger_fn = re.search(
        r"CREATE FUNCTION prevent_mutation.*?RAISE EXCEPTION.*?;", schema_sql, re.DOTALL
    )
    assert trigger_fn, "append-only trigger function must RAISE EXCEPTION"


def test_signals_carries_status_transition_fields(schema_sql: str) -> None:
    block = table_block(schema_sql, "signals")
    for column in ("iso", "project_id", "status_from", "status_to", "hash", "invalidation"):
        assert re.search(rf"^\s*{column}\b", block, re.MULTILINE), f"signals.{column} missing"


def test_signals_constrains_enums_and_strength(schema_sql: str) -> None:
    block = table_block(schema_sql, "signals")
    assert "event_type" in block and "'status_transition'" in block
    assert re.search(r"strength BETWEEN 1 AND 5", block)


def test_signals_hash_is_sha256_hex(schema_sql: str) -> None:
    block = table_block(schema_sql, "signals")
    assert re.search(r"hash\s+text NOT NULL CHECK \(hash ~ '\^\[0-9a-f\]\{64\}\$'\)", block)



@pytest.fixture(scope="module")
def rls_sql() -> str:
    return load_migration("0002_rls.sql")


def test_rls_enabled_on_every_table(rls_sql: str) -> None:
    for table in EXPECTED_TABLES:
        assert re.search(rf"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY", rls_sql), table


def test_anon_has_select_only_policy_on_every_table(rls_sql: str) -> None:
    for table in EXPECTED_TABLES:
        pattern = (
            rf"CREATE POLICY anon_read_{table} ON {table}\s+FOR SELECT TO anon USING \(true\);"
        )
        assert re.search(pattern, rls_sql), f"missing anon SELECT policy for {table}"


def test_no_anon_write_policies(rls_sql: str) -> None:
    policies = re.findall(r"CREATE POLICY \w+ ON \w+\s+FOR (\w+) TO (\w+)", rls_sql)
    assert policies, "no RLS policies found — RLS migration is empty"
    for action, role in policies:
        assert (action, role) == ("SELECT", "anon"), f"unexpected policy: {action} TO {role}"


def test_anon_write_grants_revoked(rls_sql: str) -> None:
    match = re.search(
        r"REVOKE INSERT, UPDATE, DELETE, TRUNCATE\s+ON (.*?) FROM anon;", rls_sql, re.DOTALL
    )
    assert match, "REVOKE of anon writes missing"
    revoked = re.findall(r"\w+", match.group(1))
    assert revoked == ["signals", "companies", "attestations", "source_health", "alert_history"]
    grant = re.search(r"GRANT (.*?) ON (.*?) TO anon;", rls_sql, re.DOTALL)
    assert grant and grant.group(1).split() == ["SELECT"], "anon must get exactly SELECT"


def test_attestations_is_append_only(schema_sql: str) -> None:
    assert re.search(r"BEFORE UPDATE ON attestations\b", schema_sql)
    assert re.search(r"BEFORE DELETE ON attestations\b", schema_sql)


def test_index_ids_v4_migration_allows_exactly_the_three_indices() -> None:
    """0005 swaps 0003's v3 id check for the v4.0 ids, and only on an empty table."""
    sql = load_migration("0005_index_ids_v4.sql")
    assert "DROP CONSTRAINT index_levels_index_id_check" in sql
    match = re.search(r"CHECK \(index_id IN \(([^)]*)\)\)", sql)
    assert match, "index_id CHECK not found"
    ids = sorted(x.strip().strip("'") for x in match.group(1).split(","))
    assert ids == ["AS-100", "AS-MCB100", "AS-MCG100"]
    # The splice guard: refuses to widen the check over existing rows.
    assert re.search(r"IF EXISTS \(SELECT 1 FROM index_levels\) THEN\s+RAISE EXCEPTION", sql)
    assert "BEGIN;" in sql and "COMMIT;" in sql


def test_index_id_check_covers_every_computed_index() -> None:
    from pipelines.indices.compute import INDEX_IDS

    sql = load_migration("0005_index_ids_v4.sql")
    for index_id in INDEX_IDS:
        assert f"'{index_id}'" in sql, f"{index_id} is computed but rejected by the store"
