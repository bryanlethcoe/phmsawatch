import { existsSync, readFileSync } from "node:fs";
import { databaseConfigured, seedFromFile } from "../lib/db";

function loadDotEnv(): void {
  if (!existsSync(".env")) return;
  for (const line of readFileSync(".env", "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

async function main(): Promise<void> {
  loadDotEnv();
  if (!databaseConfigured()) {
    console.error("DATABASE_URL is not set. Read pages will use data/seed-data.json.");
    process.exit(1);
  }
  const result = await seedFromFile();
  console.log(`Schema ready. Upserted ${result.upserted} records from data/seed-data.json.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
