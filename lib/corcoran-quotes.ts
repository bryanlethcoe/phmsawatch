import rawCatalog from "@/data/corcoran-quotes.json";
import type { CorcoranQuotesCatalog } from "@/lib/corcoran-quotes-parse";

export const CORCORAN_QUOTES_PATH = "/corcoran-quotes";
export const CORCORAN_QUOTES_NAV_LABEL = "Corcoran Quotes";

export const corcoranQuotes = rawCatalog as CorcoranQuotesCatalog;

export const CORCORAN_TOP_PICK_COUNT = corcoranQuotes.topPicks.length;
export const CORCORAN_THEME_COUNT = corcoranQuotes.themes.length;
export const CORCORAN_QUOTE_COUNT = corcoranQuotes.themes.reduce((sum, theme) => sum + theme.quotes.length, 0);
export const CORCORAN_CITED_COUNT = corcoranQuotes.cited.quotes.length;
