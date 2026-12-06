import { redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import { getTransactions } from "@/lib/store";
import { MonthScreen } from "./month-screen";

export default async function MonthPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const transactions = await getTransactions(viewer.userId, viewer.isAdmin);

  return <MonthScreen transactions={transactions} />;
}
