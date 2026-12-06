import { NextRequest, NextResponse, after } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { addDocument, getDocuments, getNotifications } from "@/lib/store";
import { getViewer } from "@/lib/session";
import { runQueue } from "@/lib/document-queue";
import { expandUpload, UnsupportedFile } from "@/lib/statement-parse";
import type { AccountType } from "@/lib/types";

// Reading runs after the response and can take minutes.
export const maxDuration = 300;

const ACCOUNT_TYPES: AccountType[] = ["chequing", "savings", "credit_card", "investment"];

/** The queue and its notifications — one poll feeds the bell and the list. */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [documents, inbox] = await Promise.all([
    getDocuments(viewer.userId),
    getNotifications(viewer.userId),
  ]);
  return NextResponse.json({ documents, ...inbox });
}

/** Stores one uploaded file (or each statement in a ZIP) as pending. */
export async function POST(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const form = await request.formData();
    const file = form.get("file");
    const accountName = String(form.get("accountName") ?? "").trim();
    const accountType = form.get("accountType") as AccountType;

    if (!(file instanceof File)) return NextResponse.json({ error: "No file provided" }, { status: 400 });
    if (!accountName) return NextResponse.json({ error: "Account name is required" }, { status: 400 });
    if (!ACCOUNT_TYPES.includes(accountType)) {
      return NextResponse.json({ error: "Unknown account type" }, { status: 400 });
    }

    const documents = [];
    for (const { filename, content } of expandUpload(file.name, Buffer.from(await file.arrayBuffer()))) {
      documents.push(await addDocument(
        { id: uuidv4(), filename: filename.slice(0, 200), content, accountName, accountType }, viewer.userId
      ));
    }

    after(() => runQueue(viewer.userId));
    return NextResponse.json({ documents }, { status: 201 });
  } catch (error) {
    if (error instanceof UnsupportedFile) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Document upload error:", error);
    return NextResponse.json({ error: "Could not store this file" }, { status: 500 });
  }
}
