import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import { getAccountById, getTransactions } from "@/lib/store";
import { AccountDetailScreen } from "./account-detail-screen";

export default async function AccountDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const { id } = await params;
  const [account, transactions] = await Promise.all([
    getAccountById(id, viewer.userId, viewer.isAdmin),
    getTransactions(viewer.userId, viewer.isAdmin),
  ]);

  if (!account) notFound();

  return (
    <AccountDetailScreen
      account={account}
      transactions={transactions.filter((t) => t.accountName === account.name)}
    />
  );
}
