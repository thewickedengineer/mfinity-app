import { NextRequest, NextResponse, after } from "next/server";
import { retryDocument } from "@/lib/store";
import { getViewer } from "@/lib/session";
import { runQueue } from "@/lib/document-queue";

export const maxDuration = 300;

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!(await retryDocument(id, viewer.userId))) {
    return NextResponse.json({ error: "Only a failed document can be retried" }, { status: 409 });
  }
  after(() => runQueue(viewer.userId));
  return NextResponse.json({ success: true });
}
