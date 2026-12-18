import rawBulletins from "@/data/advisory-bulletins.json";
import { loadAdvisoryBulletins, type AdvisoryBulletin } from "@/lib/advisory-bulletins";

/**
 * Issued pipeline advisory bulletins, newest first.
 *
 * The file keeps the 102 bulletins on PHMSA's Advisory Bulletins (Pipeline)
 * list, plus issued bulletins that list missed (ADB-2022-01, ADB-05-04,
 * ADB-05-05, and the 1998–2002 RSPA bulletins). The 2003 integrity-management
 * final rule and the 2005 notice of intent are omitted. Corrections and the
 * June 18, 2025 rescission of ADB-2021-01 are fields on the parent bulletin.
 *
 * Search and filtering run in the browser from this list. They do not read
 * the database or the runtime cache.
 */
export const advisoryBulletins: readonly AdvisoryBulletin[] = loadAdvisoryBulletins(rawBulletins);

export const ADVISORY_BULLETIN_COUNT = advisoryBulletins.length;
