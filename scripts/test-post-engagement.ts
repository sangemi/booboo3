import assert from "node:assert/strict";
import { postEngagement } from "../src/lib/post-engagement";
import { canReadPostViews, isExcludedAnalyticsIp, postViewKey } from "../src/lib/post-view-policy";

assert.equal(canReadPostViews(" SANGEMI@daum.net "), true);
assert.equal(canReadPostViews("ksaksk2112@gmail.com"), true);
assert.equal(canReadPostViews("reader@example.com"), false);

const excluded = "198.51.100.11,2001:db8::2";
const headers = (peer: string, chain: string) => new Headers({
  "x-real-ip": peer,
  "x-forwarded-for": chain,
});
assert.equal(isExcludedAnalyticsIp(headers("172.31.33.10", "198.51.100.11, 172.31.33.10"), excluded), true);
assert.equal(isExcludedAnalyticsIp(headers("172.31.33.10", "198.51.100.11, 203.0.113.1, 172.31.33.10"), excluded), false);
assert.equal(isExcludedAnalyticsIp(headers("172.31.33.10", "198.51.100.11, 172.31.33.12"), excluded), false);
assert.equal(isExcludedAnalyticsIp(headers("172.31.33.10", "[2001:db8:0::2]:48123, 172.31.33.10"), excluded), true);
assert.equal(isExcludedAnalyticsIp(headers("198.51.100.11", "203.0.113.1"), excluded), true);
assert.equal(isExcludedAnalyticsIp(headers("203.0.113.1", "198.51.100.11"), excluded), false);
assert.equal(isExcludedAnalyticsIp(new Headers(), excluded), false);
assert.equal(isExcludedAnalyticsIp(headers("198.51.100.11", ""), ""), false);

assert.deepEqual(postEngagement(4, 15, "말".repeat(360)), {
  views: 4, averageSeconds: 15, targetSeconds: 30, clickScore: 2, readingScore: 2.5, score: 4.5,
});
assert.equal(postEngagement(0, 0, "짧은 글").score, 0);
assert.equal(postEngagement(42, 120, "짧은 글").score, 10);
assert.equal(postEngagement(1, 0, "https://example.com/".repeat(100)).targetSeconds, 15);
assert.equal(postEngagement(1, 0, "말".repeat(2000)).targetSeconds, 90);
assert.equal(postViewKey("post", "reader", new Date("2026-12-02T00:00:00+09:00")),
  postViewKey("post", "reader", new Date("2026-12-02T23:00:00+09:00")));
console.log("Post engagement score and analytics exclusions passed.");
