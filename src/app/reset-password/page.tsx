"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCheck } from "lucide-react";
import { AuthLayout, AuthHeading } from "@/components/auth/auth-layout";
import { PasswordField, SubmitButton, Banner } from "@/components/auth/auth-field";
import { ProgressBar } from "@/components/ui/bits";
import { IconChip } from "@/components/ui/icon-chip";

const STRENGTH = [
  { label: "", color: "var(--line)", pct: 0 },
  { label: "Weak", color: "var(--bad)", pct: 33 },
  { label: "Fair", color: "var(--warn)", pct: 66 },
  { label: "Strong", color: "var(--em)", pct: 100 },
] as const;

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [done, setDone] = useState(false);

  // A missing token is knowable from the URL — no effect needed to say so.
  const error = submitError || (!token ? "Invalid reset link. Please request a new one." : "");

  const score = (() => {
    let s = 0;
    if (password.length >= 8) s++;
    if (/[A-Z]/.test(password)) s++;
    if (/[0-9]/.test(password)) s++;
    return password.length === 0 ? 0 : s;
  })();
  const strength = STRENGTH[score];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    if (password.length < 8) { setSubmitError("Password must be at least 8 characters."); return; }
    if (password !== confirm) { setSubmitError("Passwords do not match."); return; }

    setLoading(true);
    setSubmitError("");

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Something went wrong. Please try again.");
      } else {
        setDone(true);
        setTimeout(() => router.replace("/login"), 3000);
      }
    } catch {
      setSubmitError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="flex flex-col items-center text-center">
        <IconChip icon={CheckCheck} size={44} radius={12} color="#10b981" />
        <h2 className="mt-4 text-[20px] font-bold tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
          Password updated
        </h2>
        <p className="mt-2 text-[13px] leading-[1.6]" style={{ color: "var(--ink2)" }}>
          Taking you back to sign in…
        </p>
        <Link href="/login" className="mt-5 text-[12.5px] font-semibold hover:underline" style={{ color: "var(--em)" }}>
          Sign in now
        </Link>
      </div>
    );
  }

  return (
    <>
      <AuthHeading title="Set a new password" sub="Choose something you haven't used here before." />

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div>
          <PasswordField
            label="New password"
            autoComplete="new-password"
            value={password}
            onChange={(v) => { setPassword(v); if (submitError) setSubmitError(""); }}
          />
          {password.length > 0 && (
            <div className="mt-2 flex items-center gap-2.5">
              <ProgressBar value={strength.pct} height={3} color={strength.color} />
              <span className="shrink-0 text-[10.5px] font-semibold" style={{ color: strength.color }}>
                {strength.label}
              </span>
            </div>
          )}
          <p className="mt-1.5 text-[10.5px]" style={{ color: "var(--ink3)" }}>
            At least 8 characters. A capital and a number make it stronger.
          </p>
        </div>

        <PasswordField
          label="Confirm password"
          autoComplete="new-password"
          value={confirm}
          onChange={(v) => { setConfirm(v); if (submitError) setSubmitError(""); }}
        />

        {error && (
          <Banner tone="bad" icon={<AlertCircle style={{ width: 13, height: 13 }} />}>{error}</Banner>
        )}

        <SubmitButton loading={loading} loadingLabel="Updating…">Update password</SubmitButton>
      </form>

      <Link
        href="/login"
        className="mt-6 inline-flex w-full items-center justify-center gap-1.5 text-[12.5px]"
        style={{ color: "var(--ink2)" }}
      >
        <ArrowLeft style={{ width: 13, height: 13 }} /> Back to sign in
      </Link>
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthLayout
      headline={<>Set a new<br />password.</>}
      blurb="Pick a new password and you'll be signed straight back in."
    >
      <Suspense fallback={<div className="h-[300px]" />}>
        <ResetPasswordForm />
      </Suspense>
    </AuthLayout>
  );
}
