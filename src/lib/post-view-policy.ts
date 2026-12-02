import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { isAdminEmail } from "./admin-access";

export function canReadPostViews(email?: string | null) {
  return isAdminEmail(email);
}

function normalizeIp(value: string) {
  const candidate = value.trim()
    .replace(/^\[([^\]]+)\](?::\d+)?$/, "$1")
    .replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, "$1")
    .replace(/^::ffff:(?=\d)/i, "");
  if (isIP(candidate) === 4) return candidate;
  if (isIP(candidate) === 6 && !candidate.includes("%")) {
    return new URL(`http://[${candidate}]`).hostname.slice(1, -1);
  }
}

export function isExcludedAnalyticsIp(
  headers: Headers,
  excludedIps = process.env.ANALYTICS_EXCLUDED_IPS ?? "",
) {
  const peer = normalizeIp(headers.get("x-real-ip") ?? "");
  if (!peer || !excludedIps) return false;

  // ALB and nginx append their observed peer. Ignore client-supplied prefixes.
  const forwarded = headers.get("x-forwarded-for")?.split(",") ?? [];
  const fromAlb = /^172\.31\.(?:[0-9]|1[0-5]|3[2-9]|4[0-7])\.\d+$/.test(peer);
  const address = fromAlb
    ? normalizeIp(forwarded.at(-1) ?? "") === peer && normalizeIp(forwarded.at(-2) ?? "")
    : peer;
  return !!address && excludedIps.split(",").some((value) => normalizeIp(value) === address);
}

export function postViewKey(postId: string, visitor: string, now = new Date()) {
  const day = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return createHash("sha256").update(JSON.stringify([postId, visitor, day])).digest("hex");
}

export function siteVisitKey(visitor: string, now = new Date()) {
  const day = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return createHash("sha256").update(JSON.stringify(["site", visitor, day])).digest("hex");
}
