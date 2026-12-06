import { ScreenSkeleton } from "@/components/ui/screen-skeleton";

export default function Loading() {
  return <ScreenSkeleton kpis={0} panels={1} rows={5} panelHeight={300} />;
}
