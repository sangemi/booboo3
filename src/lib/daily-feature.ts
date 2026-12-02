import type { Mission } from "./community-data";

export const HAVRUTA_INSTAGRAM_URL = "https://instagram.com/booboolife_story";

export type HavrutaPreview = {
  imageUrl: string;
  permalink: string;
  alt: string;
};

export type HomeDailyFeature = { mission: Mission } | { havruta: HavrutaPreview | null };

const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", weekday: "short" });

export function isMissionDay(date: Date) {
  return ["Mon", "Wed", "Fri"].includes(weekday.format(date));
}

function httpsUrl(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port ? url : null;
  } catch {
    return null;
  }
}

export function latestHavrutaPreview(payload: unknown): HavrutaPreview | null {
  if (!payload || typeof payload !== "object" || !("data" in payload) ||
      !Array.isArray(payload.data)) return null;

  let latest: HavrutaPreview | null = null;
  let latestTimestamp = -Infinity;
  for (const item of payload.data) {
    if (!item || item.username !== "booboolife_story" || typeof item.timestamp !== "string" ||
        !["IMAGE", "CAROUSEL_ALBUM", "VIDEO"].includes(item.media_type)) continue;
    const timestamp = Date.parse(item.timestamp);
    if (!Number.isFinite(timestamp) || timestamp <= latestTimestamp) continue;
    const image = httpsUrl(item.media_type === "VIDEO" ? item.thumbnail_url : item.media_url);
    const post = httpsUrl(item.permalink);
    if (!image || !/(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(image.hostname) ||
        !post || !["instagram.com", "www.instagram.com"].includes(post.hostname) ||
        !/^\/(p|reel|tv)\/[\w-]+\/?$/.test(post.pathname)) continue;

    latest = {
      imageUrl: image.href,
      permalink: post.origin + post.pathname,
      alt: typeof item.caption === "string" && item.caption.trim()
        ? item.caption.trim().replace(/\s+/g, " ").slice(0, 150)
        : "부부라이프 인스타그램 게시물 이미지",
    };
    latestTimestamp = timestamp;
  }
  return latest;
}
