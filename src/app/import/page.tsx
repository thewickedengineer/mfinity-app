import { redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import { getAccounts, getDocuments, getUploads } from "@/lib/store";
import { ImportScreen } from "./import-screen";

export default async function ImportPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const [accounts, uploads, documents] = await Promise.all([
    getAccounts(viewer.userId, viewer.isAdmin),
    getUploads(viewer.userId, viewer.isAdmin),
    getDocuments(viewer.userId),
  ]);

  return <ImportScreen accounts={accounts} uploads={uploads.slice(0, 6)} initialDocuments={documents} />;
}
