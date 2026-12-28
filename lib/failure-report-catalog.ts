import rawReports from "@/data/failure-reports.json";
import { loadFailureReports, type FailureReport } from "@/lib/failure-reports";

/**
 * PHMSA pipeline failure investigation reports from the public listing.
 * Search and record-page lookup run from this file. They do not read the
 * database or the runtime cache.
 */
export const failureReports: readonly FailureReport[] = loadFailureReports(rawReports);

export const FAILURE_REPORT_COUNT = failureReports.length;
