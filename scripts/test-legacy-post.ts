import assert from "node:assert/strict";
import { legacyPostExists } from "../src/lib/legacy-post";

async function main() {
  const post = { id: 9807, brand_id: 11, status: "공개", deleted_at: "0000-00-00 00:00:00" };
  const mock = (data: unknown, status = 200): typeof fetch => async (_url, options) => {
    assert.equal(options?.cache, "no-store");
    assert.equal(JSON.parse(String(options?.body)).view_count, false);
    assert.equal(JSON.parse(String(options?.body)).BrandID, 11);
    return new Response(JSON.stringify(data), { status });
  };
  assert.equal(await legacyPostExists(9807, mock({ success: true, models: post })), true);
  for (const models of [
    {}, { ...post, id: 13759 }, { ...post, brand_id: 12 },
    { ...post, status: "비공개" }, { ...post, deleted_at: "2026-09-22 00:00:00" },
  ]) {
    assert.equal(await legacyPostExists(9807, mock({ success: true, models })), false);
  }
  assert.equal(await legacyPostExists(13759, mock({ success: false, models: {} })), false);
  assert.equal(await legacyPostExists(9807, mock({}, 500)), false);
  assert.equal(await legacyPostExists(9807, async () => { throw new Error("timeout"); }), false);
  assert.equal(await legacyPostExists(9807, async () => new Response("not json")), false);
  for (const id of [0, -1, NaN, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(await legacyPostExists(id, async () => { assert.fail("invalid ID must not fetch"); }), false);
  }
  console.log("Legacy post existence checks passed.");
}

void main();
