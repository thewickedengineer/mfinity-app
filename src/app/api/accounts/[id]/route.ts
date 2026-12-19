import { NextRequest, NextResponse } from "next/server";
import {
  AccountNameTaken, getAccountById, updateAccountDetails, type AccountDetailsPatch,
} from "@/lib/store";
import { getViewer } from "@/lib/session";
import { ACCOUNT_TYPE_LABELS } from "@/lib/account-types";
import type { AccountType } from "@/lib/types";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const account = await getAccountById(id, viewer.userId, viewer.isAdmin);
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ account });
}

/** The only fields a person edits. Everything else on an account comes from its statements. */
const EDITABLE = new Set(["name", "type", "institution", "cardName"]);
const MAX_TEXT = 120;

const isAccountType = (v: unknown): v is AccountType =>
  typeof v === "string" && Object.hasOwn(ACCOUNT_TYPE_LABELS, v);

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Expected a JSON object" }, { status: 400 });

  const extra = Object.keys(body).filter((k) => !EDITABLE.has(k));
  if (extra.length > 0) {
    return NextResponse.json({ error: `Not editable: ${extra.join(", ")}` }, { status: 400 });
  }

  const patch: AccountDetailsPatch = {};

  if ("name" in body) {
    const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
    if (!name) return NextResponse.json({ error: "The account needs a name" }, { status: 400 });
    if (name.length > MAX_TEXT) return NextResponse.json({ error: "That name is too long" }, { status: 400 });
    patch.name = name;
  }

  if ("type" in body) {
    if (!isAccountType(body.type)) return NextResponse.json({ error: "Unknown account type" }, { status: 400 });
    patch.type = body.type;
  }

  for (const key of ["institution", "cardName"] as const) {
    if (!(key in body)) continue;
    const v = body[key];
    if (v !== null && typeof v !== "string") return NextResponse.json({ error: `${key} must be text` }, { status: 400 });
    const text = v?.trim().replace(/\s+/g, " ") || null;
    if (text && text.length > MAX_TEXT) return NextResponse.json({ error: `${key} is too long` }, { status: 400 });
    patch[key] = text;
  }

  if (patch.type) {
    const current = await getAccountById(id, viewer.userId, viewer.isAdmin);
    if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });
    // Investment accounts hold positions, the others hold transactions; the
    // rows of one can't become the other.
    if ((current.type === "investment") !== (patch.type === "investment")) {
      return NextResponse.json(
        { error: "An investment account can't become a bank or card account, or the other way round" },
        { status: 400 }
      );
    }
  }

  try {
    const account = await updateAccountDetails(id, patch, viewer.userId, viewer.isAdmin);
    if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ account });
  } catch (err) {
    if (err instanceof AccountNameTaken) return NextResponse.json({ error: err.message }, { status: 409 });
    throw err;
  }
}
