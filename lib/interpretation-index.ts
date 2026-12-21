import rawIndex from "@/data/pipeline-interpretations-index.json";
import { loadInterpretationIndex, type InterpretationIndexItem } from "@/lib/interpretations";

/**
 * Lightweight catalog of issued OPS pipeline interpretations, newest first.
 *
 * Search and filtering run from this list. Full letter text stays in
 * `data/pipeline-interpretations.json` and is read only on the letter page.
 * The unique key is the PHMSA URL slug, because two letters share PI-73-012.
 */
export const interpretationIndex: readonly InterpretationIndexItem[] = loadInterpretationIndex(rawIndex);

export const INTERPRETATION_COUNT = interpretationIndex.length;
