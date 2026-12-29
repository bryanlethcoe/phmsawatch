import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseCorcoranQuotesMarkdown } from "../lib/corcoran-quotes-parse";

const sourcePath = path.join(process.cwd(), "data", "corcoran-quotes-source.md");
const outputPath = path.join(process.cwd(), "data", "corcoran-quotes.json");

const catalog = parseCorcoranQuotesMarkdown(readFileSync(sourcePath, "utf8"));
writeFileSync(outputPath, `${JSON.stringify(catalog, null, 2)}\n`);

const themeCounts = catalog.themes.map((theme) => `${theme.title} (${theme.quotes.length})`).join(", ");
console.log(`Wrote ${outputPath}`);
console.log(`Top picks: ${catalog.topPicks.length}`);
console.log(`Themes: ${catalog.themes.length} — ${themeCounts}`);
console.log(`Part I quotes: ${catalog.themes.reduce((sum, theme) => sum + theme.quotes.length, 0)}`);
console.log(`Part II cited quotes: ${catalog.cited.quotes.length}`);
