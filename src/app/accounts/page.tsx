import { redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import { getAccounts, getHoldings, getTransactions } from "@/lib/store";
import { AccountsScreen } from "./accounts-screen";

export default async function AccountsPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const [accounts, holdings, transactions] = await Promise.all([
    getAccounts(viewer.userId, viewer.isAdmin),
    getHoldings(viewer.userId, viewer.isAdmin),
    getTransactions(viewer.userId, viewer.isAdmin),
  ]);

  return <AccountsScreen accounts={accounts} holdings={holdings} transactions={transactions} />;
}
