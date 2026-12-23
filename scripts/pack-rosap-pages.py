#!/usr/bin/env python3
"""Pack extracted ROSAP page text into data/rosap-pages.json.gz. PDFs are not kept."""

from __future__ import annotations

import gzip
import json
from pathlib import Path

PAGES_DIR = Path("/tmp/rosap-pages")
REPORTS = Path("data/rosap-reports.json")
OUT = Path("data/rosap-pages.json.gz")


def main() -> None:
    reports = json.loads(REPORTS.read_text())
    expected = [row["rosap_id"] for row in reports if row["has_full_text"]]
    packed = []
    missing = []
    for rosap_id in expected:
        path = PAGES_DIR / f"dot_{rosap_id}.json"
        if not path.exists():
            missing.append(rosap_id)
            continue
        payload = json.loads(path.read_text())
        for page in payload["pages"]:
            packed.append(
                {
                    "rosap_id": rosap_id,
                    "page": page["page"],
                    "source": page["source"],
                    "text": page["text"],
                }
            )
    if missing:
        raise SystemExit(f"missing page extracts: {', '.join(missing)}")
    OUT.write_bytes(gzip.compress(json.dumps(packed, ensure_ascii=False).encode("utf-8"), compresslevel=9))
    print(f"wrote {OUT} pages={len(packed)} reports={len(expected)} bytes={OUT.stat().st_size}")


if __name__ == "__main__":
    main()
