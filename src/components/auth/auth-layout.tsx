"use client";

import Link from "next/link";
import { CheckCheck } from "lucide-react";
import { FinityIcon } from "@/components/finity-logo";

/**
 * Split shell shared by every auth page: an accent-washed marketing panel on
 * the left (desktop only) and the form on the right. The mockup doesn't cover
 * auth, so this follows the same rules as the app — token colours, hairlines,
 * no shadows — rather than inventing a second visual language.
 */
export function AuthLayout({
  headline,
  blurb,
  features,
  testimonial,
  children,
}: {
  headline: React.ReactNode;
  blurb?: string;
  features?: string[];
  testimonial?: { quote: string; author: string };
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen" style={{ background: "var(--bg)" }}>
      {/* Marketing panel */}
      <div
        className="relative hidden w-[45%] flex-col justify-between overflow-hidden p-12 lg:flex"
        style={{ background: "var(--panel)", borderRight: "1px solid var(--line)" }}
      >
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "var(--sheen)" }} />

        <div className="relative flex items-center gap-2.5">
          <FinityIcon size={34} />
          <div>
            <div className="text-[16px] font-bold leading-tight tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
              mFinity
            </div>
            <div
              className="text-[9px] font-bold uppercase leading-tight tracking-[.16em]"
              style={{ color: "var(--em)" }}
            >
              AI Finance OS
            </div>
          </div>
        </div>

        <div className="relative">
          <h1
            className="text-[34px] font-bold leading-[1.15] tracking-[-0.03em]"
            style={{ color: "var(--ink)" }}
          >
            {headline}
          </h1>

          {blurb && (
            <p className="mt-4 max-w-sm text-[13.5px] leading-[1.65]" style={{ color: "var(--ink2)" }}>
              {blurb}
            </p>
          )}

          {features && features.length > 0 && (
            <ul className="mt-7 flex flex-col gap-3">
              {features.map((f) => (
                <li key={f} className="flex items-center gap-2.5">
                  <CheckCheck style={{ width: 15, height: 15, color: "var(--em)" }} className="shrink-0" />
                  <span className="text-[13px]" style={{ color: "var(--ink2)" }}>{f}</span>
                </li>
              ))}
            </ul>
          )}

          {testimonial && (
            <div
              className="mt-8 rounded-xl p-5"
              style={{ background: "var(--panel2)", border: "1px solid var(--line)" }}
            >
              <p className="text-[12.5px] leading-[1.6]" style={{ color: "var(--ink2)" }}>
                &ldquo;{testimonial.quote}&rdquo;
              </p>
              <p className="mt-2.5 text-[12px] font-semibold" style={{ color: "var(--ink)" }}>
                {testimonial.author}
              </p>
            </div>
          )}
        </div>

        <p className="relative text-[10.5px]" style={{ color: "var(--ink3)" }}>
          © 2026 mFinity. All rights reserved.
        </p>
      </div>

      {/* Form panel */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-8">
        <div className="w-full max-w-[400px]">
          {/* Mobile brand */}
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <FinityIcon size={32} />
            <span className="text-[17px] font-bold tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
              mFinity
            </span>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

export function AuthHeading({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-7">
      <h2 className="text-[22px] font-bold tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
        {title}
      </h2>
      {sub && (
        <p className="mt-1.5 text-[13px] leading-[1.55]" style={{ color: "var(--ink2)" }}>
          {sub}
        </p>
      )}
    </div>
  );
}

export function AuthFooterLink({
  prompt,
  href,
  label,
}: {
  prompt: string;
  href: string;
  label: string;
}) {
  return (
    <p className="mt-6 text-center text-[12.5px]" style={{ color: "var(--ink2)" }}>
      {prompt}{" "}
      <Link href={href} className="font-semibold hover:underline" style={{ color: "var(--em)" }}>
        {label}
      </Link>
    </p>
  );
}
