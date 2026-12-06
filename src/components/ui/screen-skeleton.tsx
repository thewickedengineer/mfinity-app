import { Skeleton } from "./bits";

/**
 * Route-level placeholder. Blocks sit at roughly the final elements'
 * dimensions so the layout doesn't jump when the data lands.
 */
export function ScreenSkeleton({
  kpis = 4,
  panels = 2,
  rows = 0,
  panelHeight = 260,
}: {
  kpis?: number;
  panels?: number;
  rows?: number;
  panelHeight?: number;
}) {
  return (
    <div className="flex flex-col gap-3.5" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>

      {kpis > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14 }}>
          {Array.from({ length: kpis }).map((_, i) => (
            <Skeleton key={i} style={{ height: 88 }} />
          ))}
        </div>
      )}

      {panels > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 14 }}>
          {Array.from({ length: panels }).map((_, i) => (
            <Skeleton key={i} style={{ height: panelHeight }} />
          ))}
        </div>
      )}

      {rows > 0 && (
        <div className="flex flex-col gap-2">
          {Array.from({ length: rows }).map((_, i) => (
            <Skeleton key={i} style={{ height: 44 }} />
          ))}
        </div>
      )}
    </div>
  );
}
