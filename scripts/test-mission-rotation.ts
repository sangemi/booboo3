import assert from "node:assert/strict";
import { dailyMissionSelection, missions } from "../src/lib/community-data";

assert.equal(missions.length, 32);
assert.equal(new Set(missions.map(mission => mission.id)).size, 32);
assert.deepEqual(missions.slice(0, 10).map(mission => mission.id), Array.from({ length: 10 }, (_, i) => `m${i + 1}`));
const start = Date.parse("2026-09-11T00:00:00+09:00");
const cycle = Array.from({ length: 32 }, (_, i) => dailyMissionSelection(new Date(start + i * 86_400_000)).mission.id);
assert.equal(new Set(cycle).size, 32);
assert.equal(dailyMissionSelection(new Date(start + 32 * 86_400_000)).mission.id, cycle[0]);
assert.equal(dailyMissionSelection(new Date(start - 1)).missionDate.toISOString(), "2026-09-10T00:00:00.000Z");
assert.equal(dailyMissionSelection(new Date(start)).missionDate.toISOString(), "2026-09-11T00:00:00.000Z");
assert.equal(dailyMissionSelection(new Date(start + 86_399_999)).mission.id, cycle[0]);
console.log("PASS: 32 unique missions, preserved IDs, complete cycle, Korean midnight boundary.");
