import { redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import {
  getAccounts, getBalanceSnapshots, getCategoryGoals, getHoldings,
  getRecurringSummary, getTransactions,
} from "@/lib/store";
import { OverviewScreen } from "./overview-screen";

export default async function OverviewPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const [accounts, holdings, transactions, snapshots, recurring, goals] = await Promise.all([
    getAccounts(viewer.userId, viewer.isAdmin),
    getHoldings(viewer.userId, viewer.isAdmin),
    getTransactions(viewer.userId, viewer.isAdmin),
    getBalanceSnapshots(viewer.userId, viewer.isAdmin),
    getRecurringSummary(viewer.userId, viewer.isAdmin),
    getCategoryGoals(viewer.userId, viewer.isAdmin),
  ]);

  return (
    <OverviewScreen
      accounts={accounts}
      holdings={holdings}
      transactions={transactions}
      snapshots={snapshots}
      recurring={recurring}
      goals={goals}
    />
  );
}
