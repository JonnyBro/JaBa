import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDuration } from "../src/helpers/duration.js";

const MINUTE = 60_000;

test("reads English, Russian and Ukrainian units", () => {
	assert.equal(parseDuration("90m"), 90 * MINUTE);
	assert.equal(parseDuration("2h30m"), 150 * MINUTE);
	assert.equal(parseDuration("2ч 30мин"), 150 * MINUTE);
	assert.equal(parseDuration("1год 5хв"), 65 * MINUTE);
});

test("a plain number is minutes", () => {
	assert.equal(parseDuration("90"), 90 * MINUTE);
});

test("refuses anything it can't read completely", () => {
	for (const input of ["", "abc", "2x", "30m foo", "-5m"]) assert.equal(parseDuration(input), null, input);
});
