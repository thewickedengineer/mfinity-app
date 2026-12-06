"""PDF -> text, one page at a time, with the column layout kept intact.

Tesseract's plain-string output collapses the gap between a statement's
Withdrawals and Deposits columns, and that gap is the only thing saying which
way the money moved. So this reads word boxes (`image_to_data`) and lays them
back out on a fixed-width grid, the way `pdftotext -layout` does.
"""

from __future__ import annotations

import statistics
from dataclasses import dataclass, asdict

import pymupdf
import pytesseract
from PIL import Image

from .config import OcrConfig

PAGE_SEPARATOR = "\n\n---PAGE---\n\n"  # same marker the app's Mistral OCR path uses

# A horizontal gap wider than this many characters starts a new column.
# Narrower gaps are word spacing inside one phrase ("PAYMENT - THANK YOU").
COLUMN_GAP_CHARS = 2.5

# A page whose embedded text is shorter than this is treated as scanned.
MIN_TEXT_LAYER_CHARS = 80


@dataclass
class Word:
    x0: float
    y0: float
    x1: float
    y1: float
    text: str


@dataclass
class PageText:
    page: int                  # 1-based
    text: str
    source: str                # "tesseract" | "text_layer"
    confidence: float | None   # mean Tesseract word confidence, 0-100
    dpi: int | None = None

    def summary(self) -> dict:
        d = asdict(self)
        d.pop("text")
        d["chars"] = len(self.text)
        return d


def layout_words(words: list[Word]) -> str:
    """Rows by vertical overlap, columns by x position on a character grid."""
    words = [w for w in words if w.text.strip()]
    if not words:
        return ""

    char_w = statistics.median((w.x1 - w.x0) / max(len(w.text), 1) for w in words) or 1.0

    rows: list[list[Word]] = []
    for w in sorted(words, key=lambda w: (w.y0 + w.y1) / 2):
        mid = (w.y0 + w.y1) / 2
        if rows:
            last = rows[-1]
            top = statistics.median(x.y0 for x in last)
            bottom = statistics.median(x.y1 for x in last)
            if top <= mid <= bottom:
                last.append(w)
                continue
        rows.append([w])

    lines = []
    for row in rows:
        line, prev = "", None
        for w in sorted(row, key=lambda w: w.x0):
            if prev is not None and w.x0 - prev.x1 < COLUMN_GAP_CHARS * char_w:
                line += " " + w.text  # same phrase: one space, never grid padding
            else:
                col = int(round(w.x0 / char_w))
                line += " " * max(col - len(line), 1 if line else 0) + w.text
            prev = w
        lines.append(line.rstrip())
    return "\n".join(lines)


def render(page: pymupdf.Page, dpi: int, clip: pymupdf.Rect | None = None) -> Image.Image:
    pix = page.get_pixmap(dpi=dpi, colorspace=pymupdf.csGRAY, clip=clip)
    return Image.frombytes("L", (pix.width, pix.height), pix.samples)


def tesseract_image(image: Image.Image, cfg: OcrConfig, psm: int | None = None) -> tuple[str, float | None]:
    data = pytesseract.image_to_data(
        image,
        lang=cfg.lang,
        config=f"--psm {psm or cfg.psm}",
        output_type=pytesseract.Output.DICT,
    )
    words, confs = [], []
    for i, text in enumerate(data["text"]):
        conf = float(data["conf"][i])
        if conf < 0 or not text.strip():
            continue
        left, top = data["left"][i], data["top"][i]
        words.append(Word(left, top, left + data["width"][i], top + data["height"][i], text))
        confs.append(conf)
    return layout_words(words), (round(statistics.mean(confs), 1) if confs else None)


def text_layer(page: pymupdf.Page) -> str:
    words = [Word(x0, y0, x1, y1, t) for x0, y0, x1, y1, t, *_ in page.get_text("words")]
    return layout_words(words)


def read_page(doc: pymupdf.Document, index: int, cfg: OcrConfig, *, dpi: int | None = None,
              psm: int | None = None, force_ocr: bool = False) -> PageText:
    page = doc[index]
    if cfg.mode == "auto" and not force_ocr:
        embedded = text_layer(page)
        if len(embedded.strip()) >= MIN_TEXT_LAYER_CHARS:
            return PageText(index + 1, embedded, "text_layer", None)
    dpi = dpi or cfg.dpi
    text, conf = tesseract_image(render(page, dpi), cfg, psm)
    return PageText(index + 1, text, "tesseract", conf, dpi)


def read_region(doc: pymupdf.Document, index: int, cfg: OcrConfig, box: tuple[float, float, float, float],
                dpi: int = 500) -> PageText:
    """OCR one rectangle of a page at high resolution. `box` is (left, top, right, bottom) as 0-1 fractions."""
    page = doc[index]
    r = page.rect
    left, top, right, bottom = box
    clip = pymupdf.Rect(r.x0 + left * r.width, r.y0 + top * r.height,
                     r.x0 + right * r.width, r.y0 + bottom * r.height)
    # psm 6 assumes a block of text, which suits a summary box or a column slice.
    text, conf = tesseract_image(render(page, dpi, clip), cfg, 6)
    return PageText(index + 1, text, "tesseract", conf, dpi)


def read_document(doc: pymupdf.Document, cfg: OcrConfig) -> list[PageText]:
    return [read_page(doc, i, cfg) for i in range(doc.page_count)]


def join_pages(pages: list[PageText]) -> str:
    return PAGE_SEPARATOR.join(p.text for p in pages)


def tesseract_version() -> str | None:
    try:
        return str(pytesseract.get_tesseract_version())
    except (pytesseract.TesseractNotFoundError, OSError):
        return None
