import { NextResponse } from "next/server";
import { markNotificationsRead } from "@/lib/store";
import { getViewer } from "@/lib/session";

export async function POST() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await markNotificationsRead(viewer.userId);
  return NextResponse.json({ success: true });
}
