import { NextRequest, NextResponse } from "next/server";
import { deleteDocument } from "@/lib/store";
import { getViewer } from "@/lib/session";

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  // Already gone is the outcome the caller wanted.
  await deleteDocument(id, viewer.userId);
  return NextResponse.json({ success: true });
}
