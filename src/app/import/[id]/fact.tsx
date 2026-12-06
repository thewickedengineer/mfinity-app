import { Eyebrow } from "@/components/ui/card";

/** A labelled figure. `children` replaces the value with an editor. */
export function Fact({
  label, value, sub, mono, tone, divider, children,
}: {
  label: string;
  value: string;
  sub?: string;
  mono?: boolean;
  tone?: "em";
  divider?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={divider ? "px-3.5 py-1" : "py-1 pr-3.5"}
      style={{ borderLeft: divider ? "1px solid var(--line)" : undefined }}
    >
      <Eyebrow>{label}</Eyebrow>
      {children ? <div className="mt-1">{children}</div> : (
        <div
          className={`mt-1.5 truncate text-[12.5px] font-semibold ${mono ? "mf-num" : ""}`}
          style={{ color: tone === "em" ? "var(--em)" : "var(--ink)" }}
        >
          {value}
        </div>
      )}
      {sub && <div className="text-[10.5px]" style={{ color: "var(--ink3)" }}>{sub}</div>}
    </div>
  );
}
