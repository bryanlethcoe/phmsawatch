import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/** Build a module-level cached loader for a bundled JSON file under data/. */
export function cachedDataJson<TRaw, TValue = TRaw>(
  filename: `${string}.json`,
  transform?: (parsed: TRaw) => TValue,
  fallback?: () => TValue,
): () => TValue {
  const stem = filename.slice(0, -".json".length);
  let cached: TValue | undefined;
  let loaded = false;
  return () => {
    if (loaded) return cached as TValue;
    const filePath = path.join(process.cwd(), "data", `${stem}.json`);
    if (fallback && !existsSync(filePath)) {
      cached = fallback();
      loaded = true;
      return cached;
    }
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as TRaw;
    cached = transform ? transform(parsed) : (parsed as unknown as TValue);
    loaded = true;
    return cached;
  };
}
