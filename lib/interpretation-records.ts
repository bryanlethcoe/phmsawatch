import rawInterpretations from "@/data/pipeline-interpretations.json";
import {
  isInterpretationSlug,
  loadPipelineInterpretations,
  type PipelineInterpretation,
} from "@/lib/interpretations";

/**
 * Issued OPS pipeline interpretations, including redacted letter text.
 * Import this module only from server pages. The catalog uses the lightweight index.
 */
export const pipelineInterpretations: readonly PipelineInterpretation[] =
  loadPipelineInterpretations(rawInterpretations);

const bySlug = new Map(pipelineInterpretations.map((item) => [item.slug, item]));

export function interpretationBySlug(slug: string): PipelineInterpretation | undefined {
  if (!isInterpretationSlug(slug)) return undefined;
  return bySlug.get(slug);
}
