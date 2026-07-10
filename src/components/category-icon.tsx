"use client";

import {
  TrendingUp, UtensilsCrossed, ShoppingBag, Heart, Coffee,
  Dumbbell, ShieldCheck, GraduationCap, ArrowLeftRight, Zap, Car,
  Film, ShoppingCart, Home, Banknote, Percent,
  CircleDollarSign, RotateCcw, MoreHorizontal,
} from "lucide-react";
import type { TransactionCategory } from "@/lib/types";
import { CATEGORY_CONFIG } from "@/lib/types";

const iconMap: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  TrendingUp, UtensilsCrossed, ShoppingBag, Heart, Coffee,
  Dumbbell, ShieldCheck, GraduationCap, ArrowLeftRight, Zap, Car,
  Film, ShoppingCart, Home, Banknote, Percent,
  CircleDollarSign, RotateCcw, MoreHorizontal,
};

interface CategoryIconProps {
  category: TransactionCategory;
  size?: "sm" | "md" | "lg";
}

export function CategoryIcon({ category, size = "md" }: CategoryIconProps) {
  const config = CATEGORY_CONFIG[category];
  const Icon = iconMap[config.icon] || MoreHorizontal;

  const sizeClasses = {
    sm: "w-8 h-8",
    md: "w-10 h-10",
    lg: "w-12 h-12",
  };

  const iconSizes = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <div
      className={`${sizeClasses[size]} rounded-xl flex items-center justify-center`}
      style={{ backgroundColor: config.color + "15" }}
    >
      <Icon className={iconSizes[size]} style={{ color: config.color }} />
    </div>
  );
}
