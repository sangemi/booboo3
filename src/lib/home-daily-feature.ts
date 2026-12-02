import { dailyMissionSelection } from "@/lib/community-data";
import { getTodayCommunityMission } from "@/lib/community-service";
import { isMissionDay, latestHavrutaPreview, type HomeDailyFeature } from "@/lib/daily-feature";

export async function getHomeDailyFeature(userId?: string): Promise<HomeDailyFeature> {
  if (isMissionDay(new Date())) {
    const mission = await getTodayCommunityMission(userId).catch(() => dailyMissionSelection().mission);
    return { mission };
  }

  const token = process.env.BOOBOO_INSTAGRAM_ACCESS_TOKEN?.trim();
  if (!token) return { havruta: null };

  const url = new URL("https://graph.instagram.com/v24.0/me/media");
  url.searchParams.set("fields", "media_type,media_url,thumbnail_url,permalink,timestamp,caption,username");
  url.searchParams.set("limit", "12");
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(3500),
    });
    return { havruta: response.ok ? latestHavrutaPreview(await response.json()) : null };
  } catch {
    return { havruta: null };
  }
}
