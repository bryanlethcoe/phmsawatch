#!/usr/bin/env python3
"""Extract requester letters from issued interpretation PDFs and stored letter text."""

from __future__ import annotations

import json
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "pipeline-interpretations.json"
INDEX = ROOT / "data" / "pipeline-interpretations-index.json"
PDF_DIR = Path("/tmp/interp-pdfs")
OUT = ROOT / "data" / "interpretation-requests.json"

EMAIL = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.I)
PHONE = re.compile(
    r"(?:\+?1[\s.-])?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]\d{4}\b"
)
STREET = re.compile(
    r"\b\d{1,6}[^\S\n]+(?:[A-Za-z0-9.'#-]+[^\S\n]+){0,6}"
    r"(?:Street|St|Road|Rd|Avenue|Ave|Highway|Hwy|Boulevard|Blvd|Lane|Ln|"
    r"Court|Ct|Drive|Dr|Place|Pl|Trail|Parkway|Pkwy|Way|Circle|Cir|"
    r"Terrace|Ter|Square|Sq)\b\.?",
    re.I,
)
PO_BOX = re.compile(r"\bP\.?\s*O\.?\s*Box\s+\d+\b", re.I)
HONORIFIC_NAME = re.compile(
    r"\b((?:Mr|Mrs|Ms|Miss|Dr|Capt)\.?)\s+([A-Z][A-Za-z'’-]+(?:\s+[A-Z]\.)?(?:\s+[A-Z][A-Za-z'’-]+)?)"
)
DEAR_LINE = re.compile(r"\b(Dear)\s+([^:\n,]+)([:,])", re.I)
FROM_LINE = re.compile(r"^(From:?\s*)(.+)$", re.I | re.M)
CC_LINE = re.compile(r"^((?:cc|xc)\s*:\s*)(.+)$", re.I | re.M)
PERSON_NAME = re.compile(
    r"^[A-Z][A-Za-z.'’\-]+(?:\s+[A-Z]\.)?(?:\s+[A-Z][A-Za-z.'’\-]+){0,3}(?:,\s*(?:P\.?E\.?|Jr\.?|Sr\.?|II|III|IV))?$"
)

PHMSA_HINTS = (
    "1200 new jersey",
    "400 seventh street",
    "materials transportation bureau",
    "pipeline and hazardous materials safety administration",
    "research and special programs administration",
    "office of pipeline safety provides written clarifications",
    "digitally signed by",
)
PHMSA_CLOSE = (
    "office of standards",
    "associate administrator",
    "office of pipeline safety",
    "materials transportation bureau",
    "director, office of",
    "acting director",
)
REQUEST_HINTS = (
    "request for interpretation",
    "request for a written",
    "interpretation request",
    "pursuant to 49",
    "190.11",
    "i am requesting",
    "we request",
    "respectfully request",
    "please provide an interpretation",
    "seeking an interpretation",
    "formal request",
)
AGENCY_ADDRESSEE = (
    "phmsa",
    "office of pipeline safety",
    "department of transportation",
    "materials transportation",
    "pipeline and hazardous",
    "u.s. department of transportation",
    "us department of transportation",
    "information resources manager",
)

INCOMING_PAGES = {
    "pi-18-0010": {
        "url": "https://www.phmsa.dot.gov/standards-rulemaking/pipeline/interpretations/pi-18-0010-r",
        "text": (
            "April 4, 2018\n"
            "From David Chislea\n"
            "Manager, Gas Operations Section\n"
            "Michigan Public Service Commission\n\n"
            "1. Are compressor station relief valves that protect downstream facilities, when a pressure "
            "control failure causes an exceedance of MAOP (maximum allowable operating pressure), the only "
            "relief valves required to be inspected under 49 CFR 192.731(a)?\n\n"
            "2. If the answer to question #1 is \"no,\" what relief valves must be inspected at a minimum, "
            "such as thermal relief or redundant relief valves that were not explicitly installed to comply "
            "with the inspection and testing requirements of 49 CFR 192.731(a)?\n\n"
            "3. If the answer to question #1 is \"no,\" what inspection intervals are required on non-MAOP "
            "protecting relief valves (such as thermal relief or redundant relief valves), specifically in regards to:\n\n"
            "a. 49 CFR 192.739?\n\n"
            "b. 49 CFR 192.743?\n\n"
            "c. 49 CFR 192.201?\n\n"
            "4. If the answer to question #1 is \"no,\" how are non-MAOP protecting relief valves expected to "
            "comply with the requirement of 49 CFR 192.739 in regards to being \"set to control or relieve at "
            "the correct pressure consistent with the pressure limits of § 192.201(a)\" if they are not installed "
            "to limit MAOP but for a different purpose, such as redundant relief valves or thermal relief valves "
            "in the case of ASME pressure vessels?"
        ),
    }
}


def pdf_pages(path: Path) -> list[str]:
    info = subprocess.check_output(["pdfinfo", str(path)], text=True, stderr=subprocess.DEVNULL)
    pages = int(next(line.split()[1] for line in info.splitlines() if line.startswith("Pages:")))
    out = []
    for i in range(1, pages + 1):
        text = subprocess.check_output(
            ["pdftotext", "-layout", "-f", str(i), "-l", str(i), str(path), "-"],
            text=True,
            errors="replace",
        )
        out.append(text)
    return out


def ocr_page(path: Path, page: int) -> str:
    with tempfile.TemporaryDirectory() as tmp:
        prefix = Path(tmp) / "page"
        subprocess.check_call(
            ["pdftoppm", "-f", str(page), "-l", str(page), "-r", "200", "-png", str(path), str(prefix)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        images = sorted(Path(tmp).glob("page*.png"))
        if not images:
            return ""
        return subprocess.check_output(
            ["tesseract", str(images[0]), "stdout", "--psm", "6"],
            text=True,
            errors="replace",
            stderr=subprocess.DEVNULL,
        )


def normalize(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = text.replace("\u00a0", " ")
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def letters_ratio(text: str) -> float:
    if not text:
        return 0.0
    letters = sum(ch.isalpha() for ch in text)
    return letters / max(len(text), 1)


def looks_like_letter_text(text: str) -> bool:
    clean = normalize(text)
    if len(clean) < 80:
        return False
    if letters_ratio(clean) < 0.45:
        return False
    words = re.findall(r"[A-Za-z]{3,}", clean)
    return len(words) >= 20


def is_scan_page(text: str) -> bool:
    return len(normalize(text)) < 40


def nonempty_lines(text: str) -> list[str]:
    return [line.strip() for line in text.splitlines() if line.strip()]


def head_text(text: str, count: int = 10) -> str:
    return "\n".join(nonempty_lines(text)[:count]).lower()


def is_phmsa_sender_page(text: str) -> bool:
    low = text.lower()
    top = " ".join(nonempty_lines(text)[:3]).lower()
    head = head_text(text, 8)
    if "provides written clarifications" in low:
        return True
    if "digitally signed by" in low and re.search(r"gale|satterthwaite", low):
        return True
    starts_as_dot = bool(
        re.search(r"^(?:u\.?s\.?|us)\.?\s+department", top)
        or top.startswith("department of transportation")
        or "u.s. department of transportation" in top
        or "us. department" in top
        or top.startswith("u.s. department")
    )
    if starts_as_dot and (
        "pipeline and hazardous" in low[:700]
        or "1200 new jersey" in head
        or "400 seventh" in head
        or "research and special programs" in low[:700]
    ):
        return True
    if "materials transportation" in top and "bureau" in head:
        return True
    if re.search(r"\bdear\b", low) and any(
        phrase in low
        for phrase in (
            "this responds to your",
            "in regard to your letter",
            "in a letter to the pipeline",
            "you requested an interpretation",
            "thank you for your letter",
            "this letter is to inform you that phmsa has withdrawn",
        )
    ):
        if any(token in low for token in PHMSA_CLOSE) or "sincerely" in low:
            return True
    return False


def is_response_continuation(text: str) -> bool:
    lines = nonempty_lines(text)
    if not lines:
        return False
    first = lines[0].lower()
    if re.fullmatch(r"\d+", first) or re.match(r"page\s+\d+", first):
        return True
    if "provides written clarifications" in text.lower():
        return True
    return False


def is_request_page(text: str) -> bool:
    low = text.lower()
    if is_phmsa_sender_page(text) and "provides written clarifications" in low:
        return False
    hits = sum(1 for hint in REQUEST_HINTS if hint in low)
    addressed = sum(1 for hint in AGENCY_ADDRESSEE if hint in low)
    if is_phmsa_sender_page(text) and hits == 0:
        return False
    if hits and addressed:
        return True
    if "dear " in low and addressed and not is_phmsa_sender_page(text):
        return True
    if re.search(r"^from:?\s+\S+", text, re.I | re.M) and ("interpretation" in low or "phmsa" in low):
        return True
    if hits >= 2 and not is_phmsa_sender_page(text):
        return True
    # Company letterhead followed by a date, then a PHMSA addressee.
    if addressed and re.search(r"\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\b", low):
        if not is_phmsa_sender_page(text):
            return True
    return False


def split_pdf_pages(pages: list[str]) -> tuple[str, str, list[int]]:
    """Return (status_hint, request_text, scan_page_numbers)."""
    if not pages:
        return "empty", "", []
    request_start = None
    scan_pages: list[int] = []
    seen_response = False
    for i, page in enumerate(pages):
        if is_scan_page(page):
            if seen_response:
                scan_pages.append(i + 1)
                if request_start is None:
                    request_start = i
            continue
        if request_start is None:
            if seen_response and is_request_page(page) and "provides written clarifications" not in page.lower():
                request_start = i
                continue
            if is_phmsa_sender_page(page) or (
                seen_response and is_response_continuation(page) and not is_request_page(page)
            ):
                seen_response = True
                continue
            if seen_response and looks_like_letter_text(page) and not is_response_continuation(page):
                request_start = i
                continue
            if seen_response:
                continue
            # Old one-page responses sometimes lack a modern letterhead.
            if is_phmsa_sender_page(page) or (
                re.search(r"\bdear\b", page, re.I) and "your letter" in page.lower()
            ):
                seen_response = True
                continue
        # request already started; keep collecting below
    if request_start is None and scan_pages:
        return "scan", "", scan_pages
    if request_start is None:
        joined = "\n\n".join(pages)
        split = split_stored_text(joined)
        if split:
            return "extracted", split, []
        return "none", "", []
    chunks = []
    for page in pages[request_start:]:
        if is_scan_page(page):
            continue
        if is_phmsa_sender_page(page) and not is_request_page(page):
            # Keep earlier agency letters only when they are clearly enclosed background,
            # not a second PHMSA response after the request has started.
            if chunks:
                chunks.append(page)
            continue
        if looks_like_letter_text(page) or is_request_page(page):
            chunks.append(page)
        elif chunks and len(normalize(page)) < 400:
            chunks.append(page)
    text = normalize("\n\n".join(chunks))
    if looks_like_letter_text(text):
        return "extracted", text, scan_pages
    if scan_pages:
        return "scan", "", scan_pages
    return "none", "", []


def split_stored_text(text: str) -> str | None:
    clean = normalize(text)
    if not clean:
        return None
    # Find the last PHMSA closing, then keep a following letter if present.
    matches = list(re.finditer(r"\bSincerely(?: yours)?\b|\bRespectfully(?: submitted)?\b", clean, re.I))
    if len(matches) < 1:
        return None
    for match in reversed(matches):
        after = clean[match.end() :]
        window = after[:500].lower()
        if not any(token in window for token in PHMSA_CLOSE):
            continue
        # Skip signature block lines.
        rest = after
        rest = re.sub(
            r"^.*?(?:\n\n|$)",
            "",
            rest,
            count=1,
            flags=re.S,
        )
        # Drop remaining signature/title lines until a blank line followed by letter content.
        parts = re.split(r"\n\s*\n", after, maxsplit=6)
        candidate = ""
        for idx, part in enumerate(parts):
            low = part.lower()
            if idx == 0:
                continue
            if any(token in low for token in PHMSA_CLOSE) and len(part) < 240:
                continue
            if "provides written clarifications" in low:
                continue
            candidate = "\n\n".join(parts[idx:]).strip()
            break
        if candidate and stored_candidate_is_request(candidate):
            return candidate
    # Two-letter files that begin with the response and later include Dear again.
    dear = list(re.finditer(r"\bDear\b", clean))
    if len(dear) >= 2:
        second = dear[1].start()
        block = clean[second:]
        prefix = clean[max(0, second - 350) : second]
        if stored_candidate_is_request(prefix + block):
            lines = clean[:second].splitlines()
            take = []
            for line in reversed(lines):
                if not line.strip():
                    if take:
                        break
                    continue
                if is_phmsa_sender_page(line) or any(token in line.lower() for token in PHMSA_CLOSE):
                    break
                take.append(line)
                if len(take) >= 12:
                    break
            letter = normalize("\n".join(reversed(take)) + "\n" + block)
            if stored_candidate_is_request(letter):
                return letter
    return None


PHMSA_OFFICIAL_START = re.compile(
    r"^(?:\[name redacted\]|original sign(?:ed)? by|/?signed/?|"
    r"richard|melvin|cesar|george|john|florence|cameron|ivan|joseph|walter|"
    r"director|associate administrator|office of pipeline safety|"
    r"materials transportation|pipeline safety regulation)",
    re.I,
)


def stored_request_letter(text: str) -> str | None:
    clean = normalize(text)
    if not clean:
        return None
    # Request printed before the PHMSA response.
    first_dear = re.search(r"\bDear\b|\bGentlemen:", clean)
    responds = re.search(
        r"\b(?:This responds to your|This is in response to your|This refers to your letter|In regard to your letter)\b",
        clean,
        re.I,
    )
    if first_dear and responds and first_dear.start() < responds.start() - 40:
        prefix = clean[: responds.start()].strip()
        if stored_candidate_is_request(prefix) and not PHMSA_OFFICIAL_START.search(prefix):
            return prefix
    candidate = split_stored_text(clean)
    if not candidate:
        return None
    lines = candidate.splitlines()
    while lines and (
        not lines[0].strip()
        or PHMSA_OFFICIAL_START.search(lines[0].strip())
        or lines[0].strip().lower() in {"enclosure", "enclosures", "original signed by", "original sign by"}
    ):
        lines.pop(0)
    candidate = normalize("\n".join(lines))
    if candidate and stored_candidate_is_request(candidate) and not PHMSA_OFFICIAL_START.search(candidate):
        return candidate
    return None


def stored_candidate_is_request(text: str) -> bool:
    clean = normalize(text)
    if len(clean) < 160:
        return False
    low = clean.lower()
    if low.startswith("john a. gale") or low.startswith("cameron"):
        return False
    if re.match(r"^\d+\s", clean) or low.startswith("see ") or "hereafter" in low[:180]:
        return False
    if "tasebe:" in low[:240] or low.startswith("edits:"):
        return False
    if any(
        phrase in low[:500]
        for phrase in (
            "this responds to your",
            "this is in response to your",
            "you requested an interpretation",
            "thank you for your letter",
        )
    ):
        return False
    return is_request_page(clean) or (
        "dear " in low
        and any(hint in low for hint in REQUEST_HINTS + ("your letter", "i am writing", "this letter"))
        and looks_like_letter_text(clean)
    )


def redact_name_fragment(value: str) -> str:
    value = value.strip()
    if not value:
        return value
    if re.search(r"\b(?:PHMSA|Pipeline|Department|Office|Sir|Madam|Sirs|Committee)\b", value, re.I):
        return value
    return "[name redacted]"


def collect_person_names(text: str) -> set[str]:
    names: set[str] = set()
    for match in DEAR_LINE.finditer(text):
        target = match.group(2).strip()
        target = re.sub(r"^(?:Mr|Mrs|Ms|Miss|Dr|Capt)\.?\s+", "", target, flags=re.I)
        if target and not re.search(r"\b(?:Sir|Madam|Sirs|PHMSA|Colleague)\b", target, re.I):
            names.add(target)
    for match in HONORIFIC_NAME.finditer(text):
        names.add(match.group(2).strip())
    for match in FROM_LINE.finditer(text):
        value = match.group(2).strip()
        if PERSON_NAME.match(value.split(",")[0].strip()):
            names.add(value.split(",")[0].strip())
    for match in re.finditer(
        r"(?:Sincerely(?: yours)?|Respectfully(?: submitted)?|Very truly yours|Best regards)[,\s]*\n+(.{0,240})",
        text,
        flags=re.I | re.S,
    ):
        for line in match.group(1).splitlines():
            stripped = re.sub(r"\s+", " ", line).strip(" ,")
            stripped = re.sub(r",\s*(?:P\.?E\.?|Jr\.?)$", "", stripped, flags=re.I)
            if PERSON_NAME.match(stripped):
                names.add(stripped)
    return {name for name in names if len(name) >= 4 and " " in name}


def redact_letter(text: str) -> str:
    redacted = EMAIL.sub("[email redacted]", text)
    redacted = PHONE.sub("[phone redacted]", redacted)
    redacted = STREET.sub("[address redacted]", redacted)
    redacted = PO_BOX.sub("[address redacted]", redacted)
    names = collect_person_names(text)

    def dear_sub(match: re.Match[str]) -> str:
        target = match.group(2).strip()
        punct = match.group(3)
        if re.search(r"\b(?:Sir|Madam|Sirs|PHMSA|Colleague)\b", target, re.I):
            return match.group(0)
        return f"{match.group(1)} [name redacted]{punct}"

    redacted = DEAR_LINE.sub(dear_sub, redacted)
    redacted = HONORIFIC_NAME.sub(lambda m: f"{m.group(1)} [name redacted]", redacted)
    redacted = FROM_LINE.sub(lambda m: m.group(1) + "[name redacted]", redacted)
    redacted = CC_LINE.sub(lambda m: m.group(1) + "[name redacted]", redacted)
    for name in sorted(names, key=len, reverse=True):
        redacted = re.sub(rf"\b{re.escape(name)}\b", "[name redacted]", redacted)
    redacted = re.sub(r"[ \t]+\n", "\n", redacted)
    redacted = re.sub(r"\n{3,}", "\n\n", redacted)
    return redacted.strip()


def extract_from_pdf(path: Path) -> dict:
    pages = pdf_pages(path)
    status, text, scan_pages = split_pdf_pages(pages)
    ocr_used = False
    if status == "scan":
        ocr_chunks = []
        for page_no in scan_pages or [i + 1 for i, page in enumerate(pages) if is_scan_page(page)]:
            ocr = ocr_page(path, page_no)
            ocr_low = ocr.lower()
            if (
                looks_like_letter_text(ocr)
                and letters_ratio(ocr) >= 0.62
                and (
                    "dear " in ocr_low
                    or "request" in ocr_low
                    or "interpretation" in ocr_low
                    or "sincerely" in ocr_low
                )
            ):
                ocr_chunks.append(ocr)
        if ocr_chunks:
            text = normalize("\n\n".join(ocr_chunks))
            status = "extracted"
            ocr_used = True
        else:
            status = "scan"
    if status == "extracted":
        return {
            "status": "extracted",
            "text": redact_letter(text),
            "ocr": ocr_used,
            "pages": len(pages),
        }
    if status == "scan":
        return {"status": "scan", "pages": len(pages), "scan_pages": scan_pages}
    return {"status": "none", "pages": len(pages)}


def main() -> None:
    catalog = json.loads(CATALOG.read_text())
    index_rows = json.loads(INDEX.read_text())
    slug_by_url = {row["url"]: row["slug"] for row in index_rows}
    letters = {}
    counts = {
        "with_letter": 0,
        "without_letter": 0,
        "unchecked": 0,
        "scan_without_text": 0,
        "ocr": 0,
        "from_pdf": 0,
        "from_stored_text": 0,
        "from_incoming_page": 0,
    }
    for row in catalog:
        slug = slug_by_url[row["url"]]
        pdf_path = PDF_DIR / f"{slug}.pdf"
        record = {
            "ref_id": row["ref_id"],
            "pdf_url": row["pdf_url"],
            "source_url": row["pdf_url"],
            "source_label": "Official PHMSA PDF",
        }
        extracted = None
        pdf_checked = False
        if pdf_path.exists():
            try:
                extracted = extract_from_pdf(pdf_path)
                pdf_checked = True
            except Exception as exc:  # noqa: BLE001
                extracted = {"status": "error", "error": str(exc)}
        incoming = INCOMING_PAGES.get(slug)

        if extracted and extracted.get("status") == "extracted":
            record.update(
                {
                    "status": "extracted",
                    "text": extracted["text"],
                    "note": (
                        "The official interpretation PDF includes the requester's letter. "
                        "The letter text below was read from a scan of that PDF."
                        if extracted.get("ocr")
                        else "The official interpretation PDF includes the requester's letter after PHMSA's response."
                    ),
                }
            )
            counts["with_letter"] += 1
            counts["from_pdf"] += 1
            if extracted.get("ocr"):
                counts["ocr"] += 1
        elif incoming:
            record.update(
                {
                    "status": "extracted",
                    "text": redact_letter(incoming["text"]),
                    "source_url": incoming["url"],
                    "source_label": "PHMSA incoming request page",
                    "note": "PHMSA posted the requester's letter on a separate incoming-request page.",
                }
            )
            counts["with_letter"] += 1
            counts["from_incoming_page"] += 1
        elif extracted and extracted.get("status") == "scan":
            record.update(
                {
                    "status": "scan",
                    "note": (
                        "The official PHMSA PDF includes the requester's letter as a scan. "
                        "The scan has no extractable text, so the letter text is not shown here."
                    ),
                }
            )
            counts["with_letter"] += 1
            counts["scan_without_text"] += 1
        elif pdf_checked and extracted and extracted.get("status") == "none":
            record.update(
                {
                    "status": "not_in_published_file",
                    "note": "PHMSA's published interpretation file does not include the requester's letter.",
                }
            )
            counts["without_letter"] += 1
        else:
            record.update(
                {
                    "status": "unchecked",
                    "note": "PHMSA's official interpretation PDF often includes the requester's letter after PHMSA's response.",
                }
            )
            counts["unchecked"] += 1
        letters[slug] = record

    payload = {
        "checked_as_of": "2026-12-22",
        "catalog_letters": len(catalog),
        "counts": counts,
        "letters": letters,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(counts, indent=2))
    print("wrote", OUT, "bytes", OUT.stat().st_size)


if __name__ == "__main__":
    main()
