"""A synthetic credit-card statement with known values.

The bank is fictional. Rendered to an image-only PDF so the test exercises
Tesseract rather than an embedded text layer.
"""

from __future__ import annotations

import pymupdf

LINES = [
    ("NORTHWIND BANK", 16),
    ("Northwind Visa Infinite                        Account ending 5521 4821", 10),
    ("Statement Period: Oct 3, 2026 - Nov 2, 2026     Statement Date: Nov 2, 2026", 10),
    ("", 10),
    ("Payment Summary", 12),
    ("Previous Balance                         $1,204.17", 10),
    ("New Balance                              $1,679.39", 10),
    ("Minimum Payment                             $45.00", 10),
    ("Payment Due Date                     Nov 23, 2026", 10),
    ("Credit Limit                             $8,500.00", 10),
    ("Available Credit                         $6,820.61", 10),
    ("Annual Interest Rate   Purchases 20.99%   Cash Advances 22.99%", 10),
    ("", 10),
    ("Transactions", 12),
    ("Trans   Post    Description                                 Amount", 10),
    ("Oct 05  Oct 06  LOBLAWS #1123 TORONTO ON                     84.21", 10),
    ("Oct 09  Oct 10  TIM HORTONS #4410                             6.45", 10),
    ("Oct 12  Oct 12  PAYMENT - THANK YOU                       1,204.17-", 10),
    ("Oct 15  Oct 16  NETFLIX.COM                                  16.49", 10),
    ("Oct 20  Oct 21  SHELL C04521 TORONTO                         62.30", 10),
    ("Oct 28  Oct 29  AMAZON.CA MARKETPLACE                     1,509.94", 10),
]

EXPECTED = {
    "accountSummary": {
        "accountHolder": None, "accountNumber": "4821", "bankName": "Northwind Bank",
        "statementPeriod": "Oct 3, 2026 - Nov 2, 2026",
        "statementStartDate": "2026-10-03", "statementEndDate": "2026-11-02",
        "previousBalance": 1204.17, "closingBalance": 1679.39,
        "creditLimit": 8500.00, "minimumPayment": 45.00,
        "paymentDueDate": "2026-11-23", "statementCloseDate": "2026-11-02", "interestRate": 20.99,
    },
    "transactions": [
        {"date": "2026-10-05", "description": "LOBLAWS #1123 TORONTO ON", "amount": 84.21, "type": "debit", "category": "groceries", "confidence": 0.95},
        {"date": "2026-10-09", "description": "TIM HORTONS #4410", "amount": 6.45, "type": "debit", "category": "cafe", "confidence": 0.95},
        {"date": "2026-10-12", "description": "PAYMENT - THANK YOU", "amount": 1204.17, "type": "credit", "category": "money_transfer", "confidence": 0.9},
        {"date": "2026-10-15", "description": "NETFLIX.COM", "amount": 16.49, "type": "debit", "category": "entertainment", "confidence": 0.98},
        {"date": "2026-10-20", "description": "SHELL C04521 TORONTO", "amount": 62.30, "type": "debit", "category": "transport", "confidence": 0.9},
        {"date": "2026-10-28", "description": "AMAZON.CA MARKETPLACE", "amount": 1509.94, "type": "debit", "category": "shopping", "confidence": 0.95},
    ],
}


def card_statement_pdf(*, image_only: bool = True) -> bytes:
    src = pymupdf.open()
    page = src.new_page(width=612, height=792)
    y = 60
    for text, size in LINES:
        if text:
            page.insert_text((48, y), text, fontsize=size, fontname="cour")
        y += size + 8
    if not image_only:
        return src.tobytes()

    # Rasterise and re-wrap, so there is no text layer — like a scanned statement.
    pix = page.get_pixmap(dpi=200)
    out = pymupdf.open()
    p = out.new_page(width=612, height=792)
    p.insert_image(p.rect, pixmap=pix)
    return out.tobytes()


# ── A long statement: three pages, mostly boilerplate, like a real one ────────

import random

_MERCHANTS = [
    ("LOBLAWS #1123 TORONTO ON", "groceries"), ("TIM HORTONS #4410", "cafe"), ("NETFLIX.COM", "entertainment"),
    ("SHELL C04521 TORONTO", "transport"), ("AMAZON.CA MARKETPLACE", "shopping"), ("SHOPPERS DRUG MART #811", "health"),
    ("UBER CANADA/UBERTRIP", "transport"), ("METRO #0412", "groceries"), ("SPOTIFY P2A7C1", "entertainment"),
    ("CINEPLEX #3301", "entertainment"), ("STARBUCKS #29811", "cafe"), ("ROGERS WIRELESS", "bills_utilities"),
]
_PROMO = [
    "Earn 2x points on groceries this season! Visit northwindbank.example/rewards to learn more about",
    "our seasonal offers. Terms and conditions apply. Points are awarded on eligible purchases only and",
    "may take up to two statement periods to appear. Offer not valid on cash advances, balance transfers",
    "or fees. Northwind Bank reserves the right to change or withdraw this offer at any time without",
    "notice. Go paperless today and get your statements faster, with secure access from any device.",
]
_INTEREST_NOTE = [
    "How we calculate interest",
    "We calculate interest on each purchase from the transaction date. If you pay your New Balance in",
    "full by the Payment Due Date, you will not be charged interest on purchases that appear on this",
    "statement for the first time. Interest is charged on cash advances from the date taken. The daily",
    "interest rate is the annual rate divided by 365. Payments are applied first to the amounts that",
    "carry the lowest rate, then to the amounts with the next-lowest rate, as permitted by law. If you",
    "only make the minimum payment, it will take longer to pay off your balance and cost more interest.",
    "Your minimum payment is the greater of $10 or 2% of your New Balance plus any past-due amount.",
]
_FINE_PRINT = [
    "IMPORTANT INFORMATION ABOUT YOUR ACCOUNT",
    "Errors and disputes: if you believe there is an error on this statement, contact us within 30 days",
    "of the statement date. We will investigate and correct any error promptly. Please keep your receipts.",
    "Lost or stolen cards must be reported immediately by calling the number on the back of your card.",
    "You are not liable for unauthorized transactions if you have taken reasonable care of your card and",
    "PIN. Foreign currency transactions are converted to Canadian dollars at a rate set by the network,",
    "plus a conversion fee of 2.5% of the converted amount. The conversion rate may differ from the rate",
    "on the transaction date. Over-limit fees do not apply to this account. Returned payment fee: $25.",
    "Your privacy matters to us. We collect, use and disclose personal information as described in our",
    "privacy agreement, available on request or at northwindbank.example/privacy. You may opt out of",
    "marketing at any time. Northwind Bank is a member of the Canada Deposit Insurance Corporation for",
    "eligible deposits; credit card balances are not deposits and are not insured. Registered trademarks",
    "of Northwind Bank. Visa is a trademark of Visa International Service Association, used under licence.",
    "",
    "Interest rates in effect                 Annual Interest Rate",
    "                                         Purchases 20.99%     Cash Advances 22.99%",
    "Rates may change on 30 days' notice. See your cardholder agreement for details on how rates are set.",
] + [f"Section {n}. " + "General terms of the cardholder agreement continue to apply to this account in full force." for n in range(1, 13)]


def long_card_statement() -> tuple[bytes, dict]:
    """Three image-only pages, ~45 transactions. Returns (pdf, expected)."""
    rnd = random.Random(7)
    previous = 1204.17
    rows, day = [], 3
    for i in range(44):
        day = min(day + rnd.choice([0, 0, 1, 1, 2]), 31)
        desc, cat = rnd.choice(_MERCHANTS)
        amount = round(rnd.uniform(4, 180), 2)
        rows.append({"date": f"2026-10-{day:02d}", "description": desc, "amount": amount, "type": "debit", "category": cat})
    rows.insert(9, {"date": rows[9]["date"], "description": "PAYMENT - THANK YOU", "amount": previous,
                    "type": "credit", "category": "money_transfer"})
    debits = round(sum(r["amount"] for r in rows if r["type"] == "debit"), 2)
    closing = round(previous + debits - previous, 2)

    def money(v): return f"{v:,.2f}"
    def row_line(r):
        mon = "Oct"; d = r["date"][-2:]
        amt = money(r["amount"]) + ("-" if r["type"] == "credit" else "")
        return f"{mon} {d}  {mon} {d}  {r['description']:<38}{amt:>12}"

    page1 = [
        ("NORTHWIND BANK", 15),
        ("Northwind Visa Infinite                         Account ending 5521 4821", 8),
        ("Statement Period: Oct 3, 2026 - Nov 2, 2026      Statement Date: Nov 2, 2026", 8),
        ("", 8), ("Payment Summary", 10),
        (f"Previous Balance                          ${money(previous)}", 8),
        (f"New Balance                               ${money(closing)}", 8),
        ("Minimum Payment                              $45.00", 8),
        ("Payment Due Date                      Nov 23, 2026", 8),
        ("Credit Limit                             $12,000.00", 8),
        (f"Available Credit                          ${money(12000 - closing)}", 8),
        ("", 8), *[(l, 8) for l in _PROMO], ("", 8),
        ("Transactions", 10),
        ("Trans   Post    Description                                   Amount", 8),
        *[(row_line(r), 8) for r in rows[:22]],
    ]
    page2 = [
        ("Transactions (continued)", 10),
        ("Trans   Post    Description                                   Amount", 8),
        *[(row_line(r), 8) for r in rows[22:]],
        ("", 8), *[(l, 8) for l in _INTEREST_NOTE],
    ]
    page3 = [(l, 8) for l in _FINE_PRINT]

    out = pymupdf.open()
    for lines in (page1, page2, page3):
        src = pymupdf.open(); page = src.new_page(width=612, height=792); y = 40
        for text, size in lines:
            if text:
                page.insert_text((36, y), text, fontsize=size, fontname="cour")
            y += size + 4
        pix = page.get_pixmap(dpi=200)
        p = out.new_page(width=612, height=792); p.insert_image(p.rect, pixmap=pix)

    expected = {"previousBalance": previous, "closingBalance": closing, "creditLimit": 12000.0,
                "minimumPayment": 45.0, "paymentDueDate": "2026-11-23", "interestRate": 20.99,
                "rows": [(r["date"], round(r["amount"], 2), r["type"]) for r in rows]}
    return out.tobytes(), expected
