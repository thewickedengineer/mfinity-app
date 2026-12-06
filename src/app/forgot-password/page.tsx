"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Mail } from "lucide-react";
import { AuthLayout, AuthHeading } from "@/components/auth/auth-layout";
import { Field, SubmitButton, Banner } from "@/components/auth/auth-field";
import { IconChip } from "@/components/ui/icon-chip";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) { setError("Please enter your email address."); return; }

    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Something went wrong. Please try again.");
      else setSent(true);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      headline={<>Forgot your<br />password?</>}
      blurb="Enter the email address on your account and we'll send a secure link to set a new password. The link is valid for one hour."
    >
      {sent ? (
        <div className="flex flex-col items-center text-center">
          <IconChip icon={Mail} size={44} radius={12} color="#10b981" />
          <h2 className="mt-4 text-[20px] font-bold tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
            Check your email
          </h2>
          <p className="mt-2 text-[13px] leading-[1.6]" style={{ color: "var(--ink2)" }}>
            If an account exists for <span className="mf-num" style={{ color: "var(--ink)" }}>{email.trim()}</span>,
            a reset link is on its way. It expires in an hour.
          </p>
          <button
            onClick={() => { setSent(false); setEmail(""); }}
            className="mt-5 text-[12.5px] font-semibold hover:underline"
            style={{ color: "var(--em)" }}
          >
            Use a different address
          </button>
          <Link
            href="/login"
            className="mt-6 inline-flex items-center gap-1.5 text-[12.5px]"
            style={{ color: "var(--ink2)" }}
          >
            <ArrowLeft style={{ width: 13, height: 13 }} /> Back to sign in
          </Link>
        </div>
      ) : (
        <>
          <AuthHeading title="Reset your password" sub="We'll email you a link to set a new one." />

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <Field
              label="Email address"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(v) => { setEmail(v); if (error) setError(""); }}
            />

            {error && (
              <Banner tone="bad" icon={<AlertCircle style={{ width: 13, height: 13 }} />}>{error}</Banner>
            )}

            <SubmitButton loading={loading} loadingLabel="Sending…">Send reset link</SubmitButton>
          </form>

          <Link
            href="/login"
            className="mt-6 inline-flex w-full items-center justify-center gap-1.5 text-[12.5px]"
            style={{ color: "var(--ink2)" }}
          >
            <ArrowLeft style={{ width: 13, height: 13 }} /> Back to sign in
          </Link>
        </>
      )}
    </AuthLayout>
  );
}
