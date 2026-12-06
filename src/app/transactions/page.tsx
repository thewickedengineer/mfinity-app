import { redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import { getAccounts, getTransactions } from "@/lib/store";
import { TransactionsScreen } from "./transactions-screen";

export default async function TransactionsPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const [transactions, accounts] = await Promise.all([
    getTransactions(viewer.userId, viewer.isAdmin),
    getAccounts(viewer.userId, viewer.isAdmin),
  ]);

  return <TransactionsScreen transactions={transactions} accounts={accounts} />;
}
