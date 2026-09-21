import { NextResponse } from "next/server";
import { getRecurringSummary } from "@/lib/store";
import { auth } from "@/lib/auth";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = session.user.id;
  const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin ?? false;

  const groups = await getRecurringSummary(userId, isAdmin);
  return NextResponse.json({ groups });
}
