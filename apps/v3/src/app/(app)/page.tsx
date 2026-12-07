import { TodayView } from "@/components/today/TodayView";

export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string }>;
}) {
  const { day } = await searchParams;
  return <TodayView dayParam={day ?? null} />;
}
