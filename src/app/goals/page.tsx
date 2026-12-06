import { redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import { getCategoryGoals, getTransactions } from "@/lib/store";
import { GoalsScreen } from "./goals-screen";

export default async function GoalsPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const [goals, transactions] = await Promise.all([
    getCategoryGoals(viewer.userId, viewer.isAdmin),
    getTransactions(viewer.userId, viewer.isAdmin),
  ]);

  return <GoalsScreen initialGoals={goals} transactions={transactions} />;
}
