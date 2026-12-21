import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { schemaMigrationStatements, schemaRevisionHash, splitSchemaStatements } from "@/lib/schema-sql";

const schemaSql = readFileSync("sql/schema.sql", "utf8");

test("schema statements commit separately so a page lock is not held across the file", () => {
  const statements = schemaMigrationStatements(schemaSql);
  assert.ok(statements.length > 40);
  const pageAlter = statements.findIndex((statement) => statement.startsWith("ALTER TABLE foia_page"));
  const documentIndex = statements.findIndex((statement) =>
    statement.includes("CREATE INDEX IF NOT EXISTS foia_document_page_idx"),
  );
  const documentAlter = statements.findIndex((statement) => statement.startsWith("ALTER TABLE foia_document "));
  assert.ok(pageAlter > 0);
  assert.ok(documentIndex > 0);
  assert.ok(documentAlter > 0);
  assert.notEqual(pageAlter, documentIndex);
  assert.notEqual(pageAlter, documentAlter);
  const bundled = statements.filter(
    (statement) => statement.includes("ALTER TABLE foia_page") && statement.includes("foia_document"),
  );
  assert.deepEqual(bundled, []);
  const doBlock = statements.find((statement) => statement.startsWith("DO"));
  assert.ok(doBlock);
  assert.match(doBlock, /CREATE INDEX IF NOT EXISTS entries_operator_name_trgm_idx/);
  assert.equal(doBlock.includes("CREATE TABLE"), false);
});

test("the schema hash changes when the script changes and ignores statement splitting", () => {
  assert.equal(schemaRevisionHash(schemaSql), schemaRevisionHash(schemaSql));
  assert.notEqual(schemaRevisionHash(schemaSql), schemaRevisionHash(`${schemaSql}\n`));
  assert.deepEqual(splitSchemaStatements("SELECT 1; SELECT 2;"), ["SELECT 1", "SELECT 2"]);
  assert.deepEqual(splitSchemaStatements("DO $$\nBEGIN\n  PERFORM 1;\nEND $$;"), ["DO $$\nBEGIN\n  PERFORM 1;\nEND $$"]);
});

test("a fresh database accepts the schema twice when each statement commits alone", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    const statements = schemaMigrationStatements(schemaSql);
    // PGlite has no extension binaries. Postgres in production does. Every other statement must apply twice.
    for (const statement of [...statements, ...statements]) {
      try {
        await db.exec(statement);
      } catch (error) {
        const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
        if (code === "0A000" && statement.startsWith("CREATE EXTENSION")) continue;
        throw error;
      }
    }
    const columns = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'entries' AND column_name IN ('narrative', 'wms_activity_id')
       ORDER BY column_name`,
    );
    assert.deepEqual(
      columns.rows.map((row) => row.column_name),
      ["narrative", "wms_activity_id"],
    );
    const foia = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'foia_page' AND column_name = 'missing_since'`,
    );
    assert.equal(foia.rows.length, 1);
    const pageviews = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'pageviews'
         AND column_name IN ('country', 'region', 'city', 'referrer', 'user_agent', 'is_bot')
       ORDER BY column_name`,
    );
    assert.deepEqual(
      pageviews.rows.map((row) => row.column_name),
      ["city", "country", "is_bot", "referrer", "region", "user_agent"],
    );
    const revision = await db.query<{ relname: string }>(
      `SELECT relname FROM pg_class WHERE relname = 'schema_revision'`,
    );
    assert.equal(revision.rows.length, 1);
  } finally {
    await db.close();
  }
});

test("reads compare the schema hash instead of replaying the whole script in one transaction", () => {
  const db = readFileSync("lib/db.ts", "utf8");
  assert.match(db, /pg_advisory_xact_lock/);
  assert.equal(db.includes("pool.query(sql)"), false);
  assert.match(db, /schemaMigrationStatements/);
  const foia = readFileSync("lib/foia-read.ts", "utf8");
  const hashCheck = foia.indexOf("storedInventoryHash");
  const pageWrite = foia.indexOf("INSERT INTO foia_page");
  assert.ok(hashCheck > 0);
  assert.ok(pageWrite > hashCheck);
  assert.match(foia, /pg_advisory_xact_lock/);
});
