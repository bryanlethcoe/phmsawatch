import { createHash } from "node:crypto";

/**
 * Serializes schema changes. Taken inside each statement's own transaction so
 * two cold starts cannot interleave, and released at COMMIT so a later
 * statement does not keep the earlier table lock.
 */
export const SCHEMA_ADVISORY_LOCK = 814240015;

/** One extra statement the boot path has always applied after the schema file. */
const NARRATIVE_COLUMN = "ALTER TABLE entries ADD COLUMN IF NOT EXISTS narrative TEXT";

export function schemaRevisionHash(sql: string): string {
  return createHash("sha256").update(sql).digest("hex");
}

/**
 * Split a schema script into statements that each commit on their own.
 * One multi-statement transaction holds every lock until the end. That held
 * an AccessExclusiveLock on foia_page (and ShareLocks on earlier indexes)
 * across the whole file, which deadlocked the FOIA inventory seed.
 */
export function splitSchemaStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let i = 0;
  let dollar: string | null = null;

  while (i < sql.length) {
    if (!dollar && sql.startsWith("--", i)) {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? sql.length : end + 1;
      continue;
    }

    if (sql[i] === "$") {
      const tag = /^\$[A-Za-z0-9_]*\$/.exec(sql.slice(i));
      if (tag) {
        if (dollar === null) dollar = tag[0];
        else if (dollar === tag[0]) dollar = null;
        current += tag[0];
        i += tag[0].length;
        continue;
      }
    }

    if (!dollar && sql[i] === "'") {
      current += "'";
      i += 1;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          current += "''";
          i += 2;
          continue;
        }
        current += sql[i];
        const closed = sql[i] === "'";
        i += 1;
        if (closed) break;
      }
      continue;
    }

    if (!dollar && sql[i] === ";") {
      const statement = current.trim();
      if (statement) statements.push(statement);
      current = "";
      i += 1;
      continue;
    }

    current += sql[i];
    i += 1;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

export function schemaMigrationStatements(sql: string): string[] {
  const statements = splitSchemaStatements(sql);
  if (!statements.some((statement) => statement === NARRATIVE_COLUMN)) statements.push(NARRATIVE_COLUMN);
  return statements;
}
