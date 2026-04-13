"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import {
  Wallet, TrendingUp, CreditCard, ArrowDownCircle,
  ArrowUpCircle, Plus, Pencil, RefreshCw,
} from "lucide-react";
import { YearPicker } from "@/components/year-picker";
import { UploadModal } from "@/components/upload-modal";
import { CategoryIcon } from "@/components/category-icon";
import { formatCurrency } from "@/lib/utils";
import { CATEGORY_CONFIG } from "@/lib/types";
import type { DashboardData } from "@/lib/types";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from "recharts";

const CARD_STYLE = { background: "var(--card)", border: "1px solid var(--border)" };

export default function DashboardPage() {
  const { data: session } = useSession();
  const isAdmin = (session?.user as { isAdmin?: boolean })?.isAdmin ?? false;
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showUpload, setShowUpload] = useState(false);
  const [recalculating, setRecalculating] = useState(false);

  async function handleRecalculate() {
    setRecalculating(true);
    await fetch("/api/accounts", { method: "POST" });
    await fetchData();
    setRecalculating(false);
  }

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard?year=${year}`);
      const json = await res.json();
      setData(json);
    } catch (err) {
      console.error("Failed to fetch dashboard data:", err);
    }
    setLoading(false);
  }, [year]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const isEmpty = !data || (data.accounts.length === 0 && data.recentTransactions.length === 0);

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-8">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: "var(--foreground)" }}>Dashboard</h1>
          <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>Track your finances at a glance</p>
        </div>
        <div className="flex items-center gap-3">
          <YearPicker year={year} onChange={setYear} />
          <button
            onClick={() => setShowUpload(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90 whitespace-nowrap"
            style={{ background: "var(--primary-gradient)" }}
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Add Statement</span>
            <span className="sm:hidden">Add</span>
          </button>
        </div>
      </div>

      {isEmpty && !loading ? (
        <EmptyState onUpload={() => setShowUpload(true)} />
      ) : (
        <>
          {/* Balance Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
            <BalanceCard
              label="Net Worth"
              amount={data?.netWorth || 0}
              icon={<Wallet className="w-5 h-5" />}
              color="#10b981"
              gradient
              loading={loading}
            />
            <BalanceCard
              label="Cash Balance"
              amount={data?.totalCashBalance || 0}
              icon={<CreditCard className="w-5 h-5" />}
              color="#3b82f6"
              loading={loading}
            />
            <BalanceCard
              label="Current Outstanding"
              amount={data?.totalCreditCardOutstanding || 0}
              icon={<ArrowDownCircle className="w-5 h-5" />}
              color="#ef4444"
              loading={loading}
              subtitle="Total credit card balance owing"
            />
            <BalanceCard
              label="Investments"
              amount={data?.totalInvestmentValue || 0}
              icon={<TrendingUp className="w-5 h-5" />}
              color="#10b981"
              loading={loading}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Spending by Category */}
            <div className="lg:col-span-2">
              <div className="rounded-2xl p-6" style={CARD_STYLE}>
                <h2 className="text-base font-bold mb-5" style={{ color: "var(--foreground)" }}>
                  Spending by Category — {year}
                </h2>
                {loading ? (
                  <div className="space-y-3">
                    {[1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-14 w-full" />)}
                  </div>
                ) : data?.spendingByCategory.length ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {data.spendingByCategory.map((cat) => (
                      <div
                        key={cat.category}
                        className="flex items-center gap-3 p-4 rounded-xl transition-colors"
                        style={{ background: "var(--muted-bg)" }}
                      >
                        <CategoryIcon category={cat.category} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold" style={{ color: "var(--foreground)" }}>
                            {CATEGORY_CONFIG[cat.category].label}
                          </p>
                          <div className="flex items-center gap-2 mt-1">
                            <div
                              className="flex-1 h-1.5 rounded-full overflow-hidden"
                              style={{ background: "var(--border)" }}
                            >
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${Math.min(cat.percentage, 100)}%`,
                                  backgroundColor: CATEGORY_CONFIG[cat.category].color,
                                }}
                              />
                            </div>
                            <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                              {cat.percentage.toFixed(1)}%
                            </span>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold font-mono" style={{ color: "var(--foreground)" }}>
                            {formatCurrency(cat.amount)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-center py-8" style={{ color: "var(--muted)" }}>
                    No spending data for {year}
                  </p>
                )}
              </div>
            </div>

            {/* Recent Transactions */}
            <div className="rounded-2xl p-6" style={CARD_STYLE}>
              <h2 className="text-base font-bold mb-5" style={{ color: "var(--foreground)" }}>
                Recent Transactions
              </h2>
              {loading ? (
                <div className="space-y-3">
                  {[1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton h-12 w-full" />)}
                </div>
              ) : data?.recentTransactions.length ? (
                <div className="space-y-1">
                  {data.recentTransactions.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center gap-3 p-3 rounded-xl transition-colors hover:opacity-80"
                    >
                      <CategoryIcon category={t.category} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate" style={{ color: "var(--foreground)" }}>
                          {t.description}
                        </p>
                        <p className="text-xs" style={{ color: "var(--muted)" }}>
                          {new Date(t.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                        </p>
                      </div>
                      <p
                        className="text-sm font-bold font-mono"
                        style={{ color: t.type === "credit" ? "var(--accent)" : "var(--foreground)" }}
                      >
                        {t.type === "credit" ? "+" : "-"}{formatCurrency(t.amount)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-center py-8" style={{ color: "var(--muted)" }}>
                  No transactions for {year}
                </p>
              )}
            </div>
          </div>

          {/* Monthly Breakdown Chart */}
          {data?.monthlyTrend.some((m) => m.income > 0 || m.spending > 0) && (
            <div className="rounded-2xl p-6 mt-6" style={CARD_STYLE}>
              <h2 className="text-base font-bold mb-5" style={{ color: "var(--foreground)" }}>
                Monthly Breakdown — {year}
              </h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data!.monthlyTrend} barGap={4}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e3255" />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#8ba3be" }} />
                    <YAxis tick={{ fontSize: 12, fill: "#8ba3be" }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: "12px",
                        border: "1px solid #1e3255",
                        background: "#112035",
                        color: "#e2e8f0",
                        boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
                        fontSize: "13px",
                      }}
                    />
                    <Legend wrapperStyle={{ color: "#8ba3be" }} />
                    <Bar dataKey="income" name="Income" fill="#10b981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="spending" name="Spending" fill="#ef4444" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Accounts */}
          {data?.accounts && data.accounts.length > 0 && (
            <div className="rounded-2xl p-6 mt-6" style={CARD_STYLE}>
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-base font-bold" style={{ color: "var(--foreground)" }}>Your Accounts</h2>
                {isAdmin && (
                  <button
                    onClick={handleRecalculate}
                    disabled={recalculating}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all hover:opacity-80 disabled:opacity-50"
                    style={{ background: "var(--muted-bg)", color: "var(--muted)", border: "1px solid var(--border)" }}
                    title="Recalculate all account balances from transaction history"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? "animate-spin" : ""}`} />
                    {recalculating ? "Recalculating…" : "Recalculate Balances"}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="p-5 rounded-xl transition-all group cursor-pointer"
                    style={{ background: "var(--muted-bg)", border: "1px solid var(--border)" }}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                        {acc.type.replace("_", " ")}
                      </span>
                      <Pencil className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: "var(--muted)" }} />
                    </div>
                    <p className="text-sm font-medium" style={{ color: "var(--foreground)" }}>{acc.name}</p>
                    <p
                      className="text-xl font-bold mt-1 font-mono"
                      style={{ color: acc.balance < 0 ? "#ef4444" : "var(--foreground)" }}
                    >
                      {formatCurrency(acc.balance)}
                    </p>
                    <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                      {acc.type === "credit_card"
                        ? "balance owing"
                        : acc.balanceDate
                          ? `as of ${new Date(acc.balanceDate + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`
                          : "\u00A0"}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <UploadModal open={showUpload} onClose={() => setShowUpload(false)} onSuccess={fetchData} />
    </div>
  );
}

function BalanceCard({
  label, amount, icon, gradient, color, loading, subtitle,
}: {
  label: string;
  amount: number;
  icon: React.ReactNode;
  gradient?: boolean;
  color?: string;
  loading?: boolean;
  subtitle?: string;
}) {
  if (gradient) {
    return (
      <div className="rounded-2xl p-6 text-white" style={{ background: "var(--primary-gradient)" }}>
        <div className="flex items-center justify-between mb-4">
          <span className="text-sm font-medium text-white/80">{label}</span>
          <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">{icon}</div>
        </div>
        {loading ? (
          <div className="skeleton h-9 w-40" style={{ background: "rgba(255,255,255,0.2)" }} />
        ) : (
          <>
            <p className="text-3xl font-bold tracking-tight font-mono">{formatCurrency(amount)}</p>
            {subtitle && <p className="text-xs text-white/70 mt-2">{subtitle}</p>}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl p-6" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm font-medium" style={{ color: "var(--muted)" }}>{label}</span>
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center"
          style={{ backgroundColor: (color || "#10b981") + "22", color: color || "#10b981" }}
        >
          {icon}
        </div>
      </div>
      {loading ? (
        <div className="skeleton h-8 w-36" />
      ) : (
        <>
          <p className="text-2xl font-bold tracking-tight font-mono" style={{ color: "var(--foreground)" }}>
            {formatCurrency(amount)}
          </p>
          {subtitle && <p className="text-xs mt-2" style={{ color: "var(--muted)" }}>{subtitle}</p>}
        </>
      )}
    </div>
  );
}

function EmptyState({ onUpload }: { onUpload: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 animate-fade-in">
      <div
        className="w-20 h-20 rounded-2xl flex items-center justify-center text-white mb-6"
        style={{ background: "var(--primary-gradient)" }}
      >
        <Wallet className="w-10 h-10" />
      </div>
      <h2 className="text-xl font-bold mb-2" style={{ color: "var(--foreground)" }}>Welcome to mFinity</h2>
      <p className="text-sm mb-8 max-w-md text-center" style={{ color: "var(--muted)" }}>
        Upload your bank statements to get started. We support PDF and Excel files
        from chequing, savings, credit card, and investment accounts.
      </p>
      <button
        onClick={onUpload}
        className="flex items-center gap-2 px-8 py-3.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 transition-opacity"
        style={{ background: "var(--primary-gradient)" }}
      >
        <ArrowUpCircle className="w-5 h-5" />
        Upload Your First Statement
      </button>
    </div>
  );
}
