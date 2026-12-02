import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { TodayHavruta } from "../src/components/booboo/today-havruta";
import { HAVRUTA_INSTAGRAM_URL, isMissionDay, latestHavrutaPreview } from "../src/lib/daily-feature";

const friday = Date.parse("2026-12-04T00:00:00+09:00");
assert.deepEqual(
  Array.from({ length: 7 }, (_, day) => isMissionDay(new Date(friday + day * 86_400_000))),
  [true, false, false, true, false, true, false],
);
assert.equal(isMissionDay(new Date("2026-12-06T14:59:59Z")), false);
assert.equal(isMissionDay(new Date("2026-12-06T15:00:00Z")), true);

const photo = {
  username: "booboolife_story",
  media_type: "CAROUSEL_ALBUM",
  timestamp: "2026-12-01T03:00:00Z",
  media_url: "https://scontent.example.cdninstagram.com/card.jpg",
  permalink: "https://www.instagram.com/p/card/?tracking=value",
  caption: "부부 대화\n 연습",
};
const video = {
  ...photo,
  timestamp: "2026-12-02T03:00:00Z",
  media_type: "VIDEO",
  media_url: "https://scontent.example.cdninstagram.com/video.mp4",
  thumbnail_url: "https://scontent.example.cdninstagram.com/reel.jpg",
};
assert.equal(latestHavrutaPreview({ data: [{ ...photo, username: "other" }] }), null);
assert.equal(latestHavrutaPreview({ data: [{ ...photo, media_url: "https://cdninstagram.com.invalid/card.jpg" }] }), null);
assert.equal(latestHavrutaPreview({ data: [{ ...photo, permalink: "javascript:alert(1)" }] }), null);
assert.equal(latestHavrutaPreview({ error: { code: 190 } }), null);
const preview = latestHavrutaPreview({ data: [photo, video] });
assert.equal(preview?.imageUrl, video.thumbnail_url);
assert.equal(preview?.permalink, "https://www.instagram.com/p/card/");
assert.equal(preview?.alt, "부부 대화 연습");

const html = renderToStaticMarkup(<TodayHavruta preview={preview} />);
assert.match(html, /오늘의 하브루타/);
assert.match(html, /<img[^>]+reel\.jpg/);
assert.match(html, /href="https:\/\/www\.instagram\.com\/p\/card\/"/);
const fallback = renderToStaticMarkup(<TodayHavruta preview={null} />);
assert.ok(fallback.includes(`href="${HAVRUTA_INSTAGRAM_URL}"`));
assert.match(fallback, /인스타그램에서 보기/);
assert.doesNotMatch(fallback, /<img\b/);
console.log("KST schedule, latest Instagram image and fallback passed.");
