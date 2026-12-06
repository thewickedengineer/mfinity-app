/** Auth pages must not inherit the dashboard skeleton from app/loading.tsx. */
export default function Loading() {
  return <div className="min-h-screen" style={{ background: "var(--bg)" }} />;
}
