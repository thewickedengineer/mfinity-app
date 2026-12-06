import { NextResponse, after } from "next/server";
import { getViewer } from "@/lib/session";
import { runQueue } from "@/lib/document-queue";

export const maxDuration = 300;

/** Restarts the queue if it isn't running — after a server restart, or on
 *  Vercel where each run reads a single document. */
export async function POST() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  after(() => runQueue(viewer.userId));
  return NextResponse.json({ started: true }, { status: 202 });
}
