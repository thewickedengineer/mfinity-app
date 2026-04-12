"use client";

import { useState, useEffect, useCallback } from "react";
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend,
  AreaChart, Area,
} from "recharts";
import { MonthPicker } from "@/components/month-picker";
import { CategoryIcon } from "@/components/category-icon";
import { formatCurrency } from "@/lib/utils";
import { CATEGORY_CONFIG } from "@/lib/types";
import type { DashboardData } from "@/lib/types";
import { TrendingUp, TrendingDown, Target, Wallet } from "lucide-react";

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
  const [month, setMonth] = useState(getCurrentMonth());
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard?month=${month}`);
      setData(await res.json());
    } catch (err) {
      console.error("Failed to fetch insights:", err);
    }
    setLoading(false);
  }, [month]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const pieData = (data?.spendingByCategory || []).map((cat) => ({
    name: CATEGORY_CONFIG[cat.category].label,
    value: cat.amount,
    color: CATEGORY_CONFIG[cat.category].color,
    category: cat.category,
    percentage: cat.percentage,
  }));

  const savingsRate =
    data && data.currentYearIncome > 0
      ? ((data.currentYearIncome - data.currentYearSpending) / data.currentYearIncome) * 100
      : 0;

  const hasData = pieData.length > 0 || (data?.monthlyTrend || []).some((m) => m.income > 0 || m.spending > 0);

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

      {!hasData && !loading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <Target className="w-16 h-16 mb-4" style={{ color: "var(--muted)" }} />
          <h2 className="text-lg font-bold mb-2" style={{ color: "var(--foreground)" }}>No Data Yet</h2>
          <p className="text-sm" style={{ color: "var(--muted)" }}>Upload your bank statements to see insights</p>
        </div>
      ) : (
        <>
          {/* Key Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
            <MetricCard label="Total Income" value={formatCurrency(data?.currentYearIncome || 0)} icon={<TrendingUp className="w-5 h-5" />} color="#10b981" loading={loading} />
            <MetricCard label="Total Spending" value={formatCurrency(data?.currentYearSpending || 0)} icon={<TrendingDown className="w-5 h-5" />} color="#ef4444" loading={loading} />
            <MetricCard label="Savings Rate" value={`${savingsRate.toFixed(1)}%`} icon={<Target className="w-5 h-5" />} color={savingsRate >= 20 ? "#10b981" : "#f59e0b"} loading={loading} />
            <MetricCard label="Net Worth" value={formatCurrency(data?.netWorth || 0)} icon={<Wallet className="w-5 h-5" />} color="#3b82f6" loading={loading} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            {/* Spending Pie Chart */}
            <div className="rounded-2xl p-6" style={CARD_STYLE}>
              <h2 className="text-base font-bold mb-5" style={{ color: "var(--foreground)" }}>Spending Breakdown</h2>
              {loading ? (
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
                      <div key={item.category} className="flex items-center gap-2.5">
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
                <p className="text-sm text-center py-12" style={{ color: "var(--muted)" }}>No spending data</p>
              )}
            </div>

            {/* Income vs Spending Bar */}
            <div className="rounded-2xl p-6" style={CARD_STYLE}>
              <h2 className="text-base font-bold mb-5" style={{ color: "var(--foreground)" }}>Income vs Spending</h2>
              {loading ? (
                <div className="skeleton h-64 w-full" />
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data?.monthlyTrend || []} barGap={4}>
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
              )}
            </div>
          </div>

          {/* Savings Trend */}
          {data?.monthlyTrend && data.monthlyTrend.some((m) => m.income > 0) && (
            <div className="rounded-2xl p-6 mb-6" style={CARD_STYLE}>
              <h2 className="text-base font-bold mb-5" style={{ color: "var(--foreground)" }}>Savings Trend</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={data.monthlyTrend.map((m) => ({ ...m, savings: m.income - m.spending }))}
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

          {/* Category Details */}
          {pieData.length > 0 && (
            <div className="rounded-2xl p-6" style={CARD_STYLE}>
              <h2 className="text-base font-bold mb-5" style={{ color: "var(--foreground)" }}>Category Details</h2>
              <div className="space-y-3">
                {pieData.map((item, idx) => (
                  <div
                    key={item.category}
                    className="flex items-center gap-4 p-4 rounded-xl animate-fade-in"
                    style={{ animationDelay: `${idx * 50}ms`, background: "var(--muted-bg)" }}
                  >
                    <span className="text-sm font-bold w-6" style={{ color: "var(--muted)" }}>#{idx + 1}</span>
                    <CategoryIcon category={item.category} />
                    <div className="flex-1">
                      <p className="text-sm font-semibold" style={{ color: "var(--foreground)" }}>{item.name}</p>
                      <div className="w-full h-2 rounded-full mt-2 overflow-hidden" style={{ background: "var(--border)" }}>
                        <div
                          className="h-full rounded-full transition-all duration-700"
                          style={{ width: `${Math.min(item.percentage, 100)}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold font-mono" style={{ color: "var(--foreground)" }}>
                        {formatCurrency(item.value)}
                      </p>
                      <p className="text-xs font-mono" style={{ color: "var(--muted)" }}>{item.percentage.toFixed(1)}%</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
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
