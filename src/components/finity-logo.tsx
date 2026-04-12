"use client";

import Image from "next/image";
import { useTheme } from "./theme-provider";
import iconDark from "@/app/icon-dark.png";
import iconLight from "@/app/icon-light.png";

interface FinityIconProps {
  size?: number;
  variant?: "dark" | "light";
  className?: string;
}

/** Theme-aware icon — uses the hook to pick dark/light PNG */
export function FinityIcon({ size = 36, variant, className }: FinityIconProps) {
  const { theme } = useTheme();
  const v = variant ?? theme;
  return (
    <Image
      src={v === "light" ? iconLight : iconDark}
      alt="mFinity"
      width={size}
      height={size}
      className={className}
      priority
    />
  );
}

/** Static variant — no hook, safe for login/signup pages that lack ThemeProvider context */
export function FinityIconStatic({
  size = 36,
  variant = "dark",
  className,
}: {
  size?: number;
  variant?: "dark" | "light";
  className?: string;
}) {
  return (
    <Image
      src={variant === "light" ? iconLight : iconDark}
      alt="mFinity"
      width={size}
      height={size}
      className={className}
      priority
    />
  );
}

/** Full wordmark: icon + "mFinity" text */
export function FinityLogo({
  iconSize = 44,
  textSize = 24,
  variant,
  className,
}: {
  iconSize?: number;
  textSize?: number;
  variant?: "dark" | "light";
  className?: string;
}) {
  const { theme } = useTheme();
  const v = variant ?? theme;
  const textColor = v === "light" ? "#1e3a5f" : "#10b981";

  return (
    <div className={`flex items-center gap-3 ${className ?? ""}`}>
      <FinityIcon size={iconSize} variant={v} />
      <span
        style={{
          fontSize: textSize,
          fontWeight: 700,
          color: textColor,
          letterSpacing: "-0.02em",
          lineHeight: 1,
        }}
      >
        mFinity
      </span>
    </div>
  );
}
