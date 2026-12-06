import { ScreenSkeleton } from "@/components/ui/screen-skeleton";

export default function Loading() {
  return <ScreenSkeleton kpis={4} panels={2} rows={0} panelHeight={320} />;
}
