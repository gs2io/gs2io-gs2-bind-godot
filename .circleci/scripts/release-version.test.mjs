import assert from "node:assert/strict";
import test from "node:test";

import { nextReleaseVersion } from "./release-version.mjs";

test("increments patch within the same release month", () => {
  assert.equal(nextReleaseVersion("2026.12.1", new Date("2026-12-10T00:00:00Z")), "2026.12.2");
});

test("resets patch to 1 in a newer release month", () => {
  assert.equal(nextReleaseVersion("2026.12.9", new Date("2027-01-01T00:00:00Z")), "2027.1.1");
});

test("rejects a current version newer than the release month", () => {
  assert.throws(() => nextReleaseVersion("2027.1.1", new Date("2026-12-10T00:00:00Z")));
});
