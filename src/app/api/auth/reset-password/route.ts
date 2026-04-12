import { NextRequest, NextResponse } from "next/server";
import { getSql, ensureSchema } from "@/lib/db";
import bcrypt from "bcryptjs";

export async function POST(request: NextRequest) {
  try {
    const { token, password } = (await request.json()) as { token?: string; password?: string };

    if (!token?.trim()) {
      return NextResponse.json({ error: "Reset token is required" }, { status: 400 });
    }
    if (!password || password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
    }

    await ensureSchema();
    const sql = getSql();

    const tokens = await sql<{ user_id: string; expires_at: Date; used: boolean }[]>`
      SELECT user_id, expires_at, used FROM password_reset_tokens WHERE token = ${token.trim()}
    `;

    if (tokens.length === 0) {
      return NextResponse.json({ error: "Invalid or expired reset link" }, { status: 400 });
    }

    const row = tokens[0];

    if (row.used) {
      return NextResponse.json({ error: "This reset link has already been used" }, { status: 400 });
    }

    if (new Date() > new Date(row.expires_at)) {
      return NextResponse.json({ error: "This reset link has expired. Please request a new one." }, { status: 400 });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await sql`UPDATE users SET password_hash = ${passwordHash} WHERE id = ${row.user_id}`;
    await sql`UPDATE password_reset_tokens SET used = true WHERE token = ${token.trim()}`;

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Reset password error:", error);
    return NextResponse.json({ error: "Failed to reset password" }, { status: 500 });
  }
}
