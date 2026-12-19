"""What the Finance app needs out of a statement.

Mirrors `TRANSACTION_SCHEMA`, `INVESTMENT_SCHEMA` and the extraction rules in
`src/lib/pdf-mistral-parser.ts`. The app runs the agent's output through
`normalizeStatement()` there, so these rules decide what the model is *asked*
for and the TypeScript side still decides what gets *stored*. Change both
together.
"""

CATEGORIES = [
    "investment", "food_dining", "shopping", "health", "cafe", "activities",
    "insurance", "education", "money_transfer", "bills_utilities", "transport",
    "entertainment", "groceries", "rent_mortgage", "salary", "interest",
    "dividend", "refund", "other",
]

ACCOUNT_TYPES = ("chequing", "savings", "credit_card", "investment")

CARD_ONLY_FIELDS = (
    "cardName", "creditLimit", "paymentDue", "minimumPayment", "paymentDueDate", "statementCloseDate", "interestRate",
)

# Lines that are balances, never transactions. Used by the prompt and by checks.py.
BALANCE_LINE_LABELS = [
    "previous balance", "previous statement balance", "balance forward",
    "balance brought forward", "carried forward", "opening balance",
    "account opening balance", "closing balance", "account closing balance",
    "ending balance", "new balance", "balance at end of period",
]

# ── What the model returns ───────────────────────────────────────────────────
#
# Transactions dominate the answer, and output tokens are the slow part of a
# model call, so each row uses one-letter keys. `expand()` maps them back to
# the app's field names. The schemas are written for strict structured
# output: every key required, nothing extra, nulls explicit.

TX_SUMMARY_FIELDS = [
    ("accountHolder", "string"), ("accountNumber", "string"), ("bankName", "string"),
    ("cardName", "string"),
    ("statementPeriod", "string"), ("statementStartDate", "string"), ("statementEndDate", "string"),
    ("previousBalance", "number"), ("closingBalance", "number"), ("creditLimit", "number"),
    ("paymentDue", "number"), ("minimumPayment", "number"), ("paymentDueDate", "string"), ("statementCloseDate", "string"),
    ("interestRate", "number"),
]
INV_SUMMARY_FIELDS = [("accountHolder", "string"), ("totalValue", "number"), ("statementDate", "string")]

# compact key -> app field
TX_KEYS = {"d": "date", "s": "description", "a": "amount", "t": "type", "c": "category", "p": "confidence"}


def _summary_schema(fields: list[tuple[str, str]]) -> dict:
    return {
        "type": "object", "additionalProperties": False,
        "required": [name for name, _ in fields],
        "properties": {name: {"type": [kind, "null"]} for name, kind in fields},
    }


COMPACT_TX_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["accountSummary", "tx"],
    "properties": {
        "accountSummary": _summary_schema(TX_SUMMARY_FIELDS),
        "tx": {"type": "array", "items": {
            "type": "object", "additionalProperties": False,
            "required": list(TX_KEYS),
            "properties": {
                "d": {"type": "string", "description": "date, YYYY-MM-DD"},
                "s": {"type": "string", "description": "description"},
                "a": {"type": "number", "description": "amount, positive, 2 decimals"},
                "t": {"type": "string", "enum": ["credit", "debit"]},
                "c": {"type": "string", "enum": CATEGORIES},
                "p": {"type": "number", "description": "category confidence 0-1"},
            },
        }},
    },
}

COMPACT_INV_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["accountSummary", "holdings"],
    "properties": {
        "accountSummary": _summary_schema(INV_SUMMARY_FIELDS),
        "holdings": {"type": "array", "items": {
            "type": "object", "additionalProperties": False,
            "required": ["symbol", "name", "quantity", "avgCost", "currentPrice", "marketValue"],
            "properties": {
                "symbol": {"type": "string"}, "name": {"type": "string"},
                "quantity": {"type": "number"}, "avgCost": {"type": "number"},
                "currentPrice": {"type": "number"}, "marketValue": {"type": "number"},
            },
        }},
    },
}

TX_OUTPUT_FORMAT = (
    'Return ONE JSON object and nothing else: {"accountSummary": {' +
    ", ".join(f'"{n}"' for n, _ in TX_SUMMARY_FIELDS) +
    ' — null when absent}, "tx": [{"d": date YYYY-MM-DD, "s": description, "a": amount, '
    '"t": "credit" or "debit", "c": category, "p": category confidence 0-1}]}. '
    '"tx" is the transactions list; its short keys keep the answer small.'
)
INV_OUTPUT_FORMAT = (
    'Return ONE JSON object and nothing else: {"accountSummary": {"accountHolder", "totalValue", '
    '"statementDate" — null when absent}, "holdings": [{"symbol", "name", "quantity", "avgCost", '
    '"currentPrice", "marketValue"}]}.'
)


def compact_schema(account_type: str) -> dict:
    return COMPACT_INV_SCHEMA if account_type == "investment" else COMPACT_TX_SCHEMA


def output_format(account_type: str) -> str:
    return INV_OUTPUT_FORMAT if account_type == "investment" else TX_OUTPUT_FORMAT


def expand(data: dict, account_type: str) -> dict:
    """The model's compact answer -> the app's extraction shape."""
    if not isinstance(data, dict):
        raise ValueError("the answer is not a JSON object")
    summary = data.get("accountSummary") if isinstance(data.get("accountSummary"), dict) else {}
    if account_type == "investment":
        holdings = data.get("holdings")
        return {"accountSummary": summary, "holdings": holdings if isinstance(holdings, list) else []}
    rows = data.get("tx", data.get("transactions"))
    rows = rows if isinstance(rows, list) else []
    return {
        "accountSummary": summary,
        "transactions": [
            {full: r.get(short, r.get(full)) for short, full in TX_KEYS.items()} if isinstance(r, dict) else r
            for r in rows
        ],
    }


TRANSACTION_RULES = f"""\
- Extract EVERY actual transaction (don't skip any).
- CRITICAL — accountSummary.closingBalance: scan the ENTIRE document for the account's final balance at the end of the statement period. Labels: "Account Closing Balance", "Closing Balance", "Ending Balance", "Balance at End of Period", "New Balance". A positive number with 2 decimals. MANDATORY when any such label appears.
- CRITICAL — accountSummary.previousBalance: the carry-over balance from the prior period. Labels: "Previous Balance", "Previous Statement Balance", "Previous Month Balance", "Last Statement Balance", "Balance from Previous Statement", "Opening Balance". A positive number with 2 decimals. MANDATORY for credit cards when any such label appears.
- accountSummary.statementStartDate / statementEndDate: first and last day of the statement period, YYYY-MM-DD.
- accountSummary.accountNumber: the last 4 digits of the account or card number ONLY — never the full number.
- accountSummary.bankName: the issuing institution as printed ("Scotiabank", "TD Canada Trust", "American Express"). Look at the logo text, the header, the return address and the fine print. Never invent one from the account holder's name.
- accountSummary.cardName: CREDIT CARDS ONLY — the card's product name as printed, usually beside the logo or in the page header ("Scotiabank Passport Visa Infinite", "American Express Cobalt Card", "TD Cash Back Visa Infinite", "Tangerine Money-Back Credit Card"). Drop the account holder's name and the card number. null when no product name is printed.
- CREDIT CARD STATEMENTS ONLY — these drive the utilisation bar, the payment panel and the billing-cycle strip. Scan the whole document, including the payment-summary box on page 1 and the fine print:
  - creditLimit: "Credit Limit", "Total Credit Limit", "Credit Line". NOT "Available Credit" (that is limit minus balance).
  - paymentDue: the FULL amount to pay by the due date, as printed: "Payment Due", "Amount Due", "Total Amount Due", "Balance Due", "Statement Balance". NOT the minimum payment. null when the statement prints only a New Balance.
  - minimumPayment: "Minimum Payment", "Minimum Payment Due", "Minimum Amount Due".
  - paymentDueDate: "Payment Due Date", "Due Date", "Payment Due By". YYYY-MM-DD. Falls AFTER the statement period, usually 21-25 days after closing — if printed without a year, infer the year so it lands after statementEndDate.
  - statementCloseDate: "Statement Closing Date", "Statement Date", "Closing Date", "Cycle Close". YYYY-MM-DD. Normally equals statementEndDate; return it anyway.
  - interestRate: the ANNUAL PURCHASE rate as a percentage, e.g. 20.99 for "20.99%". Not the cash-advance or balance-transfer rate. Never a fraction (0.2099 is wrong).
  - null for any that genuinely does not appear. Never guess a credit limit or a due date.
- Chequing/savings: cardName, creditLimit, paymentDue, minimumPayment, paymentDueDate, statementCloseDate, interestRate are null.
- transactions[] holds ONLY real money movements (purchases, payments, deposits, withdrawals, fees, interest charges). These lines are NEVER transactions — capture them in accountSummary instead: {", ".join(f'"{l.title()}"' for l in BALANCE_LINE_LABELS)}.
- Dates YYYY-MM-DD.
- CRITICAL — decimal points. Canadian statements use "." for decimals and "," for thousands. OCR often drops or blurs the decimal point: "1,234 56", "1234 56", "123456" for $1,234.56 must be output as 1234.56. Judge magnitude from the surrounding amounts — groceries are not $5000.00 when the statement means $50.00. Every amount has exactly 2 decimals; append .00 if unsure of the cents.
- amount is always positive (no symbols, commas or minus). Direction goes in type:
  - "credit" = money IN (deposits, refunds, payments received, salary, interest earned, cashback)
  - "debit" = money OUT (purchases, withdrawals, fees, charges)
- Credit cards: a purchase/charge is "debit"; a payment to the card, refund or credit is "credit". A MINUS sign or "CR" on an amount means "credit". Payment lines ("PAYMENT - THANK YOU", "INTERNET BANKING PAYMENT", "ONLINE PAYMENT", "PAYMENT RECEIVED", "AUTOMATED PAYMENT", any line with "PAYMENT" and an amount) are real transactions and MUST be included as "credit".
- Chequing/savings with separate Withdrawals and Deposits columns: the column an amount sits in decides its type. Use the column positions in the OCR layout, not the description.
- confidence: certainty of the category. 0.9+ unmistakable merchant, 0.5-0.7 inferred from a partial description, below 0.5 a guess.
- category, the best match from: {", ".join(CATEGORIES)}
  salary: payroll, direct deposit | food_dining: restaurants, fast food, takeout | shopping: retail, e-commerce |
  health: pharmacy, clinic, doctor | cafe: coffee, bakeries, tea | activities: gym, sports, recreation |
  insurance: insurance premiums | education: school, courses, books, Udemy | money_transfer: e-transfer, Interac, wire, peer-to-peer |
  bills_utilities: electricity, water, internet, phone, gas | transport: Uber, taxi, fuel, transit, parking |
  entertainment: Netflix, Spotify, cinema, gaming | groceries: supermarkets | rent_mortgage: rent, mortgage |
  interest: interest earned or charged | dividend | investment: brokerage, mutual funds | refund: refunds, cashback, chargebacks |
  other: anything that doesn't clearly match"""

INVESTMENT_RULES = """\
- Extract every holding/position.
- All numbers positive and numeric (no currency symbols or commas).
- Use 0 for unavailable numeric fields."""


def rules(account_type: str) -> str:
    return INVESTMENT_RULES if account_type == "investment" else TRANSACTION_RULES
