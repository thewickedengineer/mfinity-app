import { redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import { findAlreadyAdded, getDocument } from "@/lib/store";
import { DocumentScreen, RemovedDocument } from "./document-screen";

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const { id } = await params;
  const found = await getDocument(id, viewer.userId);
  // A notification can outlive its document in an open tab.
  if (!found) return <RemovedDocument />;

  const { document, result } = found;
  const alreadyAdded = document.status === "processed" && result
    ? await findAlreadyAdded(result.transactions, document.accountName, viewer.userId)
    : new Set<string>();

  // Keyed by status so a document that finishes while open starts its review fresh.
  return (
    <DocumentScreen
      key={`${id}:${document.status}`}
      document={document}
      result={result}
      alreadyAdded={[...alreadyAdded]}
    />
  );
}
