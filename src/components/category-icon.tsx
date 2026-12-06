"use client";

import {
  TrendingUp, UtensilsCrossed, ShoppingBag, Heart, Coffee,
  Dumbbell, ShieldCheck, GraduationCap, ArrowLeftRight, Zap, Car,
  Film, ShoppingCart, Home, Banknote, Percent,
  CircleDollarSign, RotateCcw, MoreHorizontal,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { TransactionCategory } from "@/lib/types";
import { CATEGORY_CONFIG } from "@/lib/types";

const iconMap: Record<string, LucideIcon> = {
  TrendingUp, UtensilsCrossed, ShoppingBag, Heart, Coffee,
  Dumbbell, ShieldCheck, GraduationCap, ArrowLeftRight, Zap, Car,
  Film, ShoppingCart, Home, Banknote, Percent,
  CircleDollarSign, RotateCcw, MoreHorizontal,
};

/** The lucide component for a category — the single icon lookup. */
export function categoryIconFor(category: TransactionCategory): LucideIcon {
  return iconMap[CATEGORY_CONFIG[category].icon] ?? MoreHorizontal;
}

/** Bare glyph, no chip — composed by <CategoryChip /> in ui/icon-chip.tsx. */
export function CategoryGlyph({
  category,
  className,
  style,
}: {
  category: TransactionCategory;
  className?: string;
  style?: React.CSSProperties;
}) {
  const Icon = iconMap[CATEGORY_CONFIG[category].icon] ?? MoreHorizontal;
  return <Icon className={className} style={style} />;
}

interface CategoryIconProps {
  category: TransactionCategory;
  size?: "sm" | "md" | "lg";
}

/** Legacy chip sizes — used by screens not yet reworked. New screens use
 *  <CategoryChip /> from ui/icon-chip.tsx, which follows the design's 22-alpha rule. */
export function CategoryIcon({ category, size = "md" }: CategoryIconProps) {
  const config = CATEGORY_CONFIG[category];
  const Icon = iconMap[config.icon] ?? MoreHorizontal;

  const sizeClasses = { sm: "w-8 h-8", md: "w-10 h-10", lg: "w-12 h-12" };
  const iconSizes = { sm: "w-4 h-4", md: "w-5 h-5", lg: "w-6 h-6" };

  return (
    <div
      className={`${sizeClasses[size]} rounded-xl flex items-center justify-center`}
      style={{ backgroundColor: config.color + "15" }}
    >
      <Icon className={iconSizes[size]} style={{ color: config.color }} />
    </div>
  );
}
