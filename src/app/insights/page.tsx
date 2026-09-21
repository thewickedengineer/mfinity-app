"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend,
  AreaChart, Area,
} from "recharts";
import { MonthPicker } from "@/components/month-picker";
import { YearPicker } from "@/components/year-picker";
import { CategoryIcon } from "@/components/category-icon";
import { formatCurrency } from "@/lib/utils";
import { CATEGORY_CONFIG } from "@/lib/types";
import type { DashboardData } from "@/lib/types";
import { TrendingUp, TrendingDown, Target, PiggyBank, Repeat2 } from "lucide-react";
import type { RecurringGroup } from "@/lib/store";

function getCurrentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const CARD_STYLE = { background: "var(--card)", border: "1px solid var(--border)" };
const CHART_TOOLTIP_STYLE = {
  borderRadius: "12px",
  border: "1px solid #1e3255",
  background: "#112035",
  color: "#e2e8f0",
  boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
  fontSize: "13px",
};

export default function InsightsPage() {
  const router = useRouter();
  const [month, setMonth] = useState(getCurrentMonth());
  const [chartYear, setChartYear] = useState(new Date().getFullYear());
  const [monthData, setMonthData] = useState<DashboardData | null>(null);
  const [yearData, setYearData] = useState<DashboardData | null>(null);
  const [recurringGroups, setRecurringGroups] = useState<RecurringGroup[]>([]);
  const [monthLoading, setMonthLoading] = useState(true);
  const [yearLoading, setYearLoading] = useState(true);

  const fetchMonthData = useCallback(async () => {
    setMonthLoading(true);
    setMonthData(null);
    try {
      const res = await fetch(`/api/dashboard?month=${month}`);
      setMonthData(await res.json());
    } catch (err) {
      console.error("Failed to fetch monthly insights:", err);
    }
    setMonthLoading(false);
  }, [month]);

  function goToCategory(category: string) {
    router.push(`/spending?category=${category}&month=${month}`);
  }

  const fetchYearData = useCallback(async () => {
    setYearLoading(true);
    try {
      const res = await fetch(`/api/dashboard?year=${chartYear}`);
      setYearData(await res.json());
    } catch (err) {
      console.error("Failed to fetch yearly insights:", err);
    }
    setYearLoading(false);
  }, [chartYear]);

  useEffect(() => { fetchMonthData(); }, [fetchMonthData]);
  useEffect(() => { fetchYearData(); }, [fetchYearData]);
  useEffect(() => {
    fetch("/api/recurring")
      .then((r) => r.json())
      .then((d: { groups?: RecurringGroup[] }) => setRecurringGroups(d.groups ?? []))
      .catch(() => {});
  }, []);

  const pieData = (monthData?.spendingByCategory || []).map((cat) => ({
    name: CATEGORY_CONFIG[cat.category].label,
    value: cat.amount,
    color: CATEGORY_CONFIG[cat.category].color,
    category: cat.category,
    percentage: cat.percentage,
  }));

  const savingsRate =
    monthData && monthData.currentYearIncome > 0
      ? ((monthData.currentYearIncome - monthData.currentYearSpending) / monthData.currentYearIncome) * 100
      : 0;

  const hasMonthData = pieData.length > 0 || (monthData?.currentYearIncome || 0) > 0 || (monthData?.currentYearSpending || 0) > 0;
  const hasYearData = (yearData?.monthlyTrend || []).some((m) => m.income > 0 || m.spending > 0);

  const loading = monthLoading;

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-8">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: "var(--foreground)" }}>Insights</h1>
          <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>Understand your spending patterns</p>
        </div>
        <MonthPicker month={month} onChange={setMonth} />
      </div>

      {!hasMonthData && !loading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <Target className="w-16 h-16 mb-4" style={{ color: "var(--muted)" }} />
          <h2 className="text-lg font-bold mb-2" style={{ color: "var(--foreground)" }}>No Data for This Month</h2>
          <p className="text-sm" style={{ color: "var(--muted)" }}>Upload your bank statements to see insights</p>
        </div>
      ) : (
        <>
          {/* Monthly Key Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
            <MetricCard label="Total Income" value={formatCurrency(monthData?.currentYearIncome || 0)} icon={<TrendingUp className="w-5 h-5" />} color="#10b981" loading={monthLoading} />
            <MetricCard label="Total Spending" value={formatCurrency(monthData?.currentYearSpending || 0)} icon={<TrendingDown className="w-5 h-5" />} color="#ef4444" loading={monthLoading} />
            <MetricCard label="Savings Rate" value={`${savingsRate.toFixed(1)}%`} icon={<Target className="w-5 h-5" />} color={savingsRate >= 20 ? "#10b981" : "#f59e0b"} loading={monthLoading} />
            <MetricCard label="Investments" value={formatCurrency(monthData?.investmentSpending || 0)} icon={<PiggyBank className="w-5 h-5" />} color="#10b981" loading={monthLoading} />
          </div>

          {/* Spending Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            <div className="rounded-2xl p-6" style={CARD_STYLE}>
              <h2 className="text-base font-bold mb-5" style={{ color: "var(--foreground)" }}>Spending Breakdown</h2>
              {monthLoading ? (
                <div className="skeleton h-64 w-full" />
              ) : pieData.length ? (
                <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                  <div className="w-full sm:w-56 h-56 flex-shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={55}
                          outerRadius={90}
                          paddingAngle={3}
                          dataKey="value"
                          stroke="none"
                          style={{ cursor: "pointer" }}
                          onClick={(entry) => goToCategory((entry as unknown as { category: string }).category)}
                        >
                          {pieData.map((entry, i) => (
                            <Cell key={i} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value) => formatCurrency(Number(value))}
                          contentStyle={CHART_TOOLTIP_STYLE}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex-1 space-y-2 max-h-56 overflow-y-auto">
                    {pieData.map((item) => (
                      <div
                        key={item.category}
                        className="flex items-center gap-2.5 cursor-pointer hover:opacity-75 transition-opacity"
                        onClick={() => goToCategory(item.category)}
                        title={`View ${item.name} transactions`}
                      >
                        <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: item.color }} />
                        <span className="text-xs flex-1 truncate" style={{ color: "var(--muted)" }}>{item.name}</span>
                        <span className="text-xs font-bold font-mono" style={{ color: "var(--foreground)" }}>
                          {item.percentage.toFixed(0)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-center py-12" style={{ color: "var(--muted)" }}>No spending data for this month</p>
              )}
            </div>

            {/* Category Details */}
            <div className="rounded-2xl p-6" style={CARD_STYLE}>
              <h2 className="text-base font-bold mb-5" style={{ color: "var(--foreground)" }}>Category Details</h2>
              {monthLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-14 w-full" />)}
                </div>
              ) : pieData.length ? (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {pieData.map((item, idx) => (
                    <div
                      key={item.category}
                      className="flex items-center gap-3 p-3 rounded-xl animate-fade-in cursor-pointer transition-opacity hover:opacity-75"
                      style={{ animationDelay: `${idx * 50}ms`, background: "var(--muted-bg)" }}
                      onClick={() => goToCategory(item.category)}
                      title={`View ${item.name} transactions`}
                    >
                      <span className="text-xs font-bold w-5 text-right" style={{ color: "var(--muted)" }}>#{idx + 1}</span>
                      <CategoryIcon category={item.category} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate" style={{ color: "var(--foreground)" }}>{item.name}</p>
                        <div className="w-full h-1.5 rounded-full mt-1.5 overflow-hidden" style={{ background: "var(--border)" }}>
                          <div
                            className="h-full rounded-full transition-all duration-700"
                            style={{ width: `${Math.min(item.percentage, 100)}%`, backgroundColor: item.color }}
                          />
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-sm font-bold font-mono" style={{ color: "var(--foreground)" }}>
                          {formatCurrency(item.value)}
                        </p>
                        <p className="text-xs font-mono" style={{ color: "var(--muted)" }}>{item.percentage.toFixed(1)}%</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-center py-12" style={{ color: "var(--muted)" }}>No category data for this month</p>
              )}
            </div>
          </div>

          {/* Recurring Transactions Tile */}
          {recurringGroups.length > 0 && (
            <div className="rounded-2xl p-6 mb-6" style={CARD_STYLE}>
              <div className="flex items-center gap-3 mb-5">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "rgba(99,102,241,0.12)" }}>
                  <Repeat2 className="w-5 h-5" style={{ color: "#6366f1" }} />
                </div>
                <div>
                  <h2 className="text-base font-bold" style={{ color: "var(--foreground)" }}>Recurring Transactions</h2>
                  <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>Auto-detected subscription &amp; transfer patterns</p>
                </div>
              </div>

              {(["monthly", "biweekly", "weekly"] as const).map((pattern) => {
                const items = recurringGroups.filter((g) => g.pattern === pattern);
                if (items.length === 0) return null;
                const label = pattern === "monthly" ? "Monthly" : pattern === "biweekly" ? "Bi-weekly" : "Weekly";
                const badgeColor = pattern === "monthly" ? "#6366f1" : pattern === "biweekly" ? "#0ea5e9" : "#10b981";
                return (
                  <div key={pattern} className="mb-5 last:mb-0">
                    <div className="flex items-center gap-2 mb-3">
                      <span
                        className="text-xs font-bold px-2.5 py-0.5 rounded-full"
                        style={{ background: badgeColor + "18", color: badgeColor }}
                      >
                        {label}
                      </span>
                      <span className="text-xs" style={{ color: "var(--muted)" }}>{items.length} pattern{items.length !== 1 ? "s" : ""}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {items.map((g) => (
                        <div
                          key={`${g.description}-${g.amount}`}
                          className="flex items-center gap-3 px-3 py-2.5 rounded-xl"
                          style={{ background: "var(--muted-bg)", border: "1px solid var(--border)" }}
                        >
                          <CategoryIcon category={g.category as import("@/lib/types").TransactionCategory} size="sm" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate" style={{ color: "var(--foreground)" }}>{g.description}</p>
                            <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                              next{" "}
                              {new Date(g.nextExpected + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                              <span className="ml-1.5" style={{ color: "var(--muted)" }}>· {g.occurrences}×</span>
                            </p>
                          </div>
                          <p
                            className="text-sm font-bold font-mono flex-shrink-0"
                            style={{ color: g.type === "credit" ? "#10b981" : "var(--foreground)" }}
                          >
                            {g.type === "credit" ? "+" : "−"}{formatCurrency(g.amount)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Yearly Analysis Section */}
          <div className="rounded-2xl p-6 mb-6" style={CARD_STYLE}>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
              <div>
                <h2 className="text-base font-bold" style={{ color: "var(--foreground)" }}>Yearly Analysis</h2>
                <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>Income vs spending trends over the year</p>
              </div>
              <YearPicker year={chartYear} onChange={setChartYear} />
            </div>

            {yearLoading ? (
              <div className="space-y-6">
                <div className="skeleton h-64 w-full" />
                <div className="skeleton h-64 w-full" />
              </div>
            ) : !hasYearData ? (
              <p className="text-sm text-center py-12" style={{ color: "var(--muted)" }}>No data for {chartYear}</p>
            ) : (
              <div className="space-y-8">
                {/* Income vs Spending */}
                <div>
                  <h3 className="text-sm font-semibold mb-4" style={{ color: "var(--muted)" }}>Income vs Spending — {chartYear}</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={yearData?.monthlyTrend || []} barGap={4}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e3255" />
                        <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#8ba3be" }} />
                        <YAxis tick={{ fontSize: 11, fill: "#8ba3be" }} />
                        <Tooltip formatter={(value) => formatCurrency(Number(value))} contentStyle={CHART_TOOLTIP_STYLE} />
                        <Legend wrapperStyle={{ color: "#8ba3be" }} />
                        <Bar dataKey="income" name="Income" fill="#10b981" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="spending" name="Spending" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Savings Trend */}
                {(yearData?.monthlyTrend || []).some((m) => m.income > 0) && (
                  <div>
                    <h3 className="text-sm font-semibold mb-4" style={{ color: "var(--muted)" }}>Savings Trend — {chartYear}</h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart
                          data={(yearData?.monthlyTrend || []).map((m) => ({ ...m, savings: m.income - m.spending }))}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e3255" />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#8ba3be" }} />
                          <YAxis tick={{ fontSize: 11, fill: "#8ba3be" }} />
                          <Tooltip formatter={(value) => formatCurrency(Number(value))} contentStyle={CHART_TOOLTIP_STYLE} />
                          <defs>
                            <linearGradient id="savingsGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <Area
                            type="monotone"
                            dataKey="savings"
                            name="Savings"
                            stroke="#3b82f6"
                            fill="url(#savingsGrad)"
                            strokeWidth={2}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function MetricCard({
  label, value, icon, color, loading,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  color: string;
  loading: boolean;
}) {
  return (
    <div className="rounded-2xl p-5" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
      <div className="flex items-center gap-3 mb-3">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center"
          style={{ backgroundColor: color + "22", color }}
        >
          {icon}
        </div>
        <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>{label}</span>
      </div>
      {loading ? (
        <div className="skeleton h-7 w-28" />
      ) : (
        <p className="text-xl font-bold font-mono" style={{ color: "var(--foreground)" }}>{value}</p>
      )}
    </div>
  );
}
