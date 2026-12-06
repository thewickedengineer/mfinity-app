"use client";

import { Suspense, useState } from "react";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { AuthLayout, AuthHeading, AuthFooterLink } from "@/components/auth/auth-layout";
import { Field, PasswordField, SubmitButton, Banner } from "@/components/auth/auth-field";

const FEATURES = [
  "Every statement parsed and categorised",
  "Balances, cycles and due dates in one place",
  "Caps that warn you before you go over",
  "Your data, in your own Supabase",
];

const SIGNIN_ERRORS: Record<string, string> = {
  user_not_found: "No account found with that email address.",
  wrong_password: "That password doesn't match this account.",
  missing_credentials: "Enter your email address and password.",
};

function LoginForm() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState("");
  const [loading, setLoading] = useState(false);

  // NextAuth redirects to /login?error=CredentialsSignin&code=... on failed
  // login, so the message is derived from the URL rather than copied into state
  // on mount. The code comes from the CredentialsSignin subclasses in lib/auth.
  const [submitError, setSubmitError] = useState("");
  const [dismissedUrlError, setDismissedUrlError] = useState(false);
  const urlError = !dismissedUrlError && searchParams.get("error")
    ? SIGNIN_ERRORS[searchParams.get("code") ?? ""] ?? "Invalid email or password."
    : "";
  const error = submitError || urlError;

  function setError(message: string) {
    setSubmitError(message);
    setDismissedUrlError(true);
  }

  function validateEmail() {
    const v = email.trim();
    if (!v) { setEmailError("Email address is required."); return false; }
    setEmailError("");
    return true;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validateEmail()) return;
    if (!password) { setError("Please enter your password."); return; }

    setLoading(true);
    setError("");

    // Let NextAuth handle both success and failure redirects:
    //   success  → callbackUrl ("/")
    //   failure  → /login?error=CredentialsSignin  (read from the URL above)
    // Using redirect:true (default) avoids the NextAuth v5 client-side hang
    // that occurs when redirect:false is used with invalid credentials.
    try {
      await signIn("credentials", { email: email.trim(), password, callbackUrl: "/" });
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  return (
    <>
      <AuthHeading title="Sign in" sub="Pick up where you left off." />

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <Field
          label="Email address"
          type="text"
          autoComplete="username"
          placeholder="you@example.com"
          value={email}
          onChange={(v) => { setEmail(v); if (emailError) setEmailError(""); if (error) setError(""); }}
          onBlur={validateEmail}
          error={emailError}
        />

        <PasswordField
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(v) => { setPassword(v); if (error) setError(""); }}
          right={
            <Link
              href="/forgot-password"
              className="text-[11.5px] font-medium hover:underline"
              style={{ color: "var(--em)" }}
            >
              Forgot password?
            </Link>
          }
        />

        {error && (
          <Banner tone="bad" icon={<AlertCircle style={{ width: 13, height: 13 }} />}>{error}</Banner>
        )}

        <SubmitButton loading={loading} loadingLabel="Signing in…">Sign in</SubmitButton>
      </form>

      <AuthFooterLink prompt="No account?" href="/signup" label="Create one" />
    </>
  );
}

export default function LoginPage() {
  return (
    <AuthLayout
      headline={<>Welcome back to<br />your finances.</>}
      features={FEATURES}
      testimonial={{
        quote: "Every statement I own, parsed and reconciled — I finally know where I stand.",
        author: "Drashti T.",
      }}
    >
      <Suspense fallback={<div className="h-[300px]" />}>
        <LoginForm />
      </Suspense>
    </AuthLayout>
  );
}
