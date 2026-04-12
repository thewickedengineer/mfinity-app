import { NextRequest, NextResponse } from "next/server";
import { getSql, ensureSchema } from "@/lib/db";
import crypto from "crypto";

async function sendResetEmail(to: string, name: string, resetUrl: string) {
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#0d1629;border-radius:16px">
      <h1 style="color:#10b981;font-size:24px;margin:0 0 8px">mFinity</h1>
      <h2 style="color:#e2e8f0;font-size:18px;margin:0 0 20px;font-weight:600">Reset your password</h2>
      <p style="color:#8ba3be;font-size:14px;line-height:1.6;margin:0 0 24px">
        Hi ${name},<br/><br/>
        We received a request to reset your mFinity password.
        Click the button below to set a new password.
        This link expires in <strong style="color:#e2e8f0">1 hour</strong>.
      </p>
      <a href="${resetUrl}"
         style="display:inline-block;background:linear-gradient(135deg,#10b981,#059669);color:#fff;text-decoration:none;padding:14px 28px;border-radius:12px;font-size:14px;font-weight:600">
        Reset Password
      </a>
      <p style="color:#4a6080;font-size:12px;margin:24px 0 0">
        If you didn't request this, you can safely ignore this email.<br/>
        Or copy this link: <a href="${resetUrl}" style="color:#10b981">${resetUrl}</a>
      </p>
    </div>
  `;

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "mFinity <noreply@mfinity.app>",
        to: [to],
        subject: "Reset your mFinity password",
        html,
      }),
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Resend API error: ${err}`);
    }
  } else {
    // Development fallback — log the link to the server console
    console.log(`[mFinity] Password reset link for ${to}:\n${resetUrl}`);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { email } = (await request.json()) as { email?: string };
    if (!email?.trim()) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    await ensureSchema();
    const sql = getSql();

    const users = await sql<{ id: string; name: string }[]>`
      SELECT id, name FROM users WHERE email = ${email.trim().toLowerCase()}
    `;

    // Always return success — prevents email enumeration attacks
    if (users.length === 0) {
      return NextResponse.json({ success: true });
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    // Invalidate any existing unused tokens for this email
    await sql`
      UPDATE password_reset_tokens SET used = true
      WHERE email = ${email.trim().toLowerCase()} AND used = false
    `;

    await sql`
      INSERT INTO password_reset_tokens (token, user_id, email, expires_at)
      VALUES (${token}, ${users[0].id}, ${email.trim().toLowerCase()}, ${expiresAt.toISOString()})
    `;

    const baseUrl = process.env.AUTH_URL || "http://localhost:3000";
    const resetUrl = `${baseUrl}/reset-password?token=${token}`;

    await sendResetEmail(email.trim(), users[0].name, resetUrl);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Forgot password error:", error);
    return NextResponse.json({ error: "Failed to send reset email" }, { status: 500 });
  }
}
