"use client";

import type { LucideIcon } from "lucide-react";
import { CATEGORY_CONFIG } from "@/lib/types";
import type { TransactionCategory } from "@/lib/types";
import { CategoryGlyph } from "@/components/category-icon";
import { cn } from "@/lib/utils";

/**
 * The design's icon chip: a rounded square filled with the subject's colour at
 * 22 alpha, glyph at full colour. Sizes: 20 (flag chips), 26 (list rows),
 * 34 (account cards), 44 (dropzone).
 */
export function IconChip({
  icon: Icon,
  color = "var(--ink2)",
  fill,
  size = 26,
  radius = 7,
  className,
}: {
  icon: LucideIcon;
  color?: string;
  fill?: string;
  size?: number;
  radius?: number;
  className?: string;
}) {
  const glyph = Math.round(size * 0.52);
  return (
    <div
      className={cn("flex shrink-0 items-center justify-center", className)}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: fill ?? (color.startsWith("#") ? color + "22" : "var(--panel2)"),
      }}
    >
      <Icon style={{ width: glyph, height: glyph, color }} />
    </div>
  );
}

/** Icon chip for a transaction category — colour comes from CATEGORY_CONFIG. */
export function CategoryChip({ category, size = 26 }: { category: TransactionCategory; size?: number }) {
  const { color } = CATEGORY_CONFIG[category];
  const glyph = Math.round(size * 0.52);
  return (
    <div
      className="flex shrink-0 items-center justify-center"
      style={{ width: size, height: size, borderRadius: 7, background: color + "22" }}
    >
      <CategoryGlyph category={category} style={{ width: glyph, height: glyph, color }} />
    </div>
  );
}

/** Text chip for a category — same fill, colour as text. */
export function CategoryTag({ category }: { category: TransactionCategory }) {
  const { color, label } = CATEGORY_CONFIG[category];
  return (
    <span
      className="inline-flex items-center truncate rounded-[5px] px-1.5 py-[3px] text-[10.5px] font-semibold"
      style={{ background: color + "22", color }}
    >
      {label}
    </span>
  );
}
