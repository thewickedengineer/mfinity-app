"""Command line: python -m statement_reader statement.pdf --account-type credit_card"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .agent import ocr_only, read_statement
from .spec import ACCOUNT_TYPES


def main() -> int:
    p = argparse.ArgumentParser(prog="statement_reader", description=__doc__)
    p.add_argument("pdf", type=Path)
    p.add_argument("--account-type", default="chequing", choices=ACCOUNT_TYPES)
    p.add_argument("--ocr-only", action="store_true", help="print the OCR text and stop; no model call")
    p.add_argument("--filtered", action="store_true", help="with --ocr-only: print what the filter would send")
    p.add_argument("--out", type=Path, help="write the JSON result here instead of stdout")
    args = p.parse_args()

    pdf = args.pdf.read_bytes()
    if args.ocr_only:
        result = ocr_only(pdf, args.account_type)
        if not args.out:
            print(result["filteredText"] if args.filtered else result["rawText"])
            print(json.dumps({**result["ocr"], **result["input"]}, indent=2), file=sys.stderr)
            return 0
    else:
        result = read_statement(pdf, args.account_type).as_dict()

    text = json.dumps(result, indent=2, ensure_ascii=False)
    if args.out:
        args.out.write_text(text)
        print(f"wrote {args.out}", file=sys.stderr)
    else:
        print(text)
    if not args.ocr_only and not result["checks"]["passed"]:
        print("checks did not pass: " + "; ".join(i["message"] for i in result["checks"]["issues"] if i["severity"] == "error"),
              file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
