import assert from "node:assert/strict";
import { test } from "node:test";
import { safeRedirect } from "../src/web/utils.js";

test("keeps pages of the dashboard", () => {
	assert.equal(safeRedirect("/servers/1?tab=shop#top"), "/servers/1?tab=shop#top");
});

test("refuses addresses that lead to another site", () => {
	for (const redirect of ["//evil.com", "/\\evil.com", "/\t/evil.com", "https://evil.com", "", undefined])
		assert.equal(safeRedirect(redirect), "/servers", String(redirect));
});
