import assert from "node:assert/strict";

const [available, unavailable] = process.argv.slice(2);
assert.ok(available && unavailable, "Pass the URLs of two local servers: with and without a database.");

const firstResponse = await fetch(new URL("/api/community/posts?page=1", available));
assert.equal(firstResponse.status, 200);
assert.match(firstResponse.headers.get("cache-control"), /no-store/);
const first = await firstResponse.json();
const second = await fetch(new URL("/api/community/posts?page=2", available)).then((r) => r.json());
assert.equal(first.source, "database");
assert.equal(first.page, 1);
assert.equal(second.page, 2);
assert.ok(first.posts.length > 0);
assert.ok(first.posts.every((post, i, posts) =>
  i === 0 || Date.parse(posts[i - 1].createdAtIso) >= Date.parse(post.createdAtIso),
));
assert.ok(first.posts.every((post) => !second.posts.some((other) => post.id === other.id)));

const outage = await fetch(new URL("/api/community/posts?page=1", unavailable));
assert.equal(outage.status, 503);
assert.match(outage.headers.get("cache-control"), /no-store/);
assert.deepEqual(await outage.json(), { error: "POST_LIST_UNAVAILABLE" });

const home = await fetch(unavailable);
assert.equal(home.status, 200);
const html = await home.text();
assert.match(html, /다시 불러오기/);
assert.doesNotMatch(html, /퇴근 후 첫 20분이 매번 싸움으로 시작돼요/);
console.log("Community pagination and outage checks passed.");
