import { Mistral } from "@mistralai/mistralai";
import { categorizeTransaction } from "./parser";
import type { Transaction, TransactionCategory } from "./types";

const VALID_CATEGORIES: TransactionCategory[] = [
  "investment", "food_dining", "shopping", "health", "cafe", "activities", "insurance",
  "education", "money_transfer", "bills_utilities", "transport", "entertainment",
  "groceries", "rent_mortgage", "salary", "interest", "dividend", "refund", "other",
];

const CATEGORY_DESCRIPTIONS = `
- salary: payroll, direct deposit, employment income
- food_dining: restaurants, fast food, takeout (Swiggy, Zomato, DoorDash, UberEats)
- shopping: retail and e-commerce (Amazon, Flipkart, Walmart, eBay, Myntra)
- health: pharmacy, hospital, clinic, doctor, dental, lab tests
- insurance: insurance, home insurance, car insurance, medical insurance, pet insurance
- cafe: coffee shops, bakeries, tea (Starbucks, Tim Hortons, Costa)
- activities: gym, fitness, yoga, sports clubs, recreation
- education: school, university, online courses (Udemy, Coursera), books
- money_transfer: e-transfer, Interac, wire transfer, UPI, NEFT, IMPS, peer-to-peer payments
- bills_utilities: electricity, water, internet, phone, gas, hydro, telecom
- transport: Uber, Lyft, Ola, taxi, fuel, petrol, transit, parking, toll
- entertainment: Netflix, Spotify, cinema, gaming (Steam), Disney+, Prime Video
- groceries: supermarket, grocery stores (Loblaws, Costco, FreshCo, D-Mart)
- rent_mortgage: rent payments, mortgage, housing lease
- interest: interest earned or charged, int cr
- dividend: dividend payments, div credit
- investment: brokerage, SIP, mutual funds, Zerodha, Groww, Demat
- refund: refunds, cashback, reversals, chargebacks
- other: anything that doesn't clearly match another category`.trim();

function getMistralClient(): Mistral {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) throw new Error("MISTRAL_API_KEY is not set");
  return new Mistral({ apiKey });
}

// Categorize a batch of up to 50 items in a single Mistral call.
async function categorizeBatch(
  items: { description: string; type: "credit" | "debit" }[]
): Promise<TransactionCategory[]> {
  const client = getMistralClient();

  const itemList = items
    .map((item, i) => `${i + 1}. [${item.type.toUpperCase()}] ${item.description}`)
    .join("\n");

  const prompt = `You are a financial transaction categorizer.

For each transaction below, choose the BEST category from this list:
${VALID_CATEGORIES.join(", ")}

Category guide:
${CATEGORY_DESCRIPTIONS}

Transactions:
${itemList}

Return a JSON object with a single key "categories" containing an array of exactly ${items.length} category strings, one per transaction in the same order.
Example: {"categories": ["groceries", "salary", "transport"]}`;

  const response = await client.chat.complete({
    model: "mistral-small-latest",
    messages: [{ role: "user", content: prompt }],
    responseFormat: { type: "json_object" },
  });

  const text = response.choices?.[0]?.message?.content ?? "{}";
  const raw = typeof text === "string" ? text : JSON.stringify(text);
  const parsed = JSON.parse(raw) as { categories?: unknown[] };
  const cats = parsed.categories ?? [];

  const validSet = new Set<string>(VALID_CATEGORIES);
  return items.map((item, i) => {
    const cat = String(cats[i] ?? "").trim();
    return validSet.has(cat)
      ? (cat as TransactionCategory)
      : categorizeTransaction(item.description);
  });
}

const BATCH_SIZE = 50;

/**
 * Categorize an array of transactions using Mistral AI.
 * Falls back to keyword-based categorization if the API call fails.
 * Mutates and returns the same array with updated categories.
 */
export async function categorizeTransactionsWithMistral(
  transactions: Transaction[]
): Promise<Transaction[]> {
  if (transactions.length === 0) return transactions;

  if (!process.env.MISTRAL_API_KEY) {
    // No key configured — keep keyword-based categories
    return transactions;
  }

  try {
    const items = transactions.map((t) => ({ description: t.description, type: t.type }));
    const categories: TransactionCategory[] = [];

    // Process in batches to stay within token limits
    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      const batch = items.slice(i, i + BATCH_SIZE);
      const batchCategories = await categorizeBatch(batch);
      categories.push(...batchCategories);
    }

    return transactions.map((t, i) => ({ ...t, category: categories[i] ?? t.category }));
  } catch (err) {
    console.error("[categorizer] Mistral categorization failed, using keyword fallback:", err);
    // Keep whatever keyword-based category was already assigned
    return transactions;
  }
}
