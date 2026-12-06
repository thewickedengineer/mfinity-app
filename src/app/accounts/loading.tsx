import { ScreenSkeleton } from "@/components/ui/screen-skeleton";

export default function Loading() {
  return <ScreenSkeleton kpis={4} panels={3} rows={0} panelHeight={180} />;
}
