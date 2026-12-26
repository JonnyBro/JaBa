import assert from "node:assert/strict";
import { test } from "node:test";
import { nextRepeat } from "../src/helpers/repeat.js";

const next = (start: string, repeat: Parameters<typeof nextRepeat>[1], timeZone: string, now = start) =>
	new Date(nextRepeat(Date.parse(start), repeat, timeZone, Date.parse(now))).toISOString();

test("keeps the local time when the clocks change", () => {
	// 09:00 in Berlin, the clocks go forward on March 29
	assert.equal(next("2026-03-28T08:00:00Z", "daily", "Europe/Berlin"), "2026-03-29T07:00:00.000Z");
});

test("the 31st becomes the last day of a shorter month and comes back", () => {
	assert.equal(next("2026-01-31T12:00:00Z", "monthly", "UTC"), "2026-02-28T12:00:00.000Z");
	assert.equal(next("2026-01-31T12:00:00Z", "monthly", "UTC", "2026-02-28T12:00:00Z"), "2026-03-31T12:00:00.000Z");
});

test("skips the repeats missed while the bot was off", () => {
	assert.equal(next("2026-01-01T10:00:00Z", "daily", "UTC", "2026-01-10T12:00:00Z"), "2026-01-11T10:00:00.000Z");
});
