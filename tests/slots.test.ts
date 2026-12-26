import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate, Grid, toCredits } from "../src/helpers/economy/slots.js";

/** Only the middle row can win here, the other rows never match */
const middleRow = (...[a, b, c, d, e]: Grid[number]): Grid => [
	["bell", a, "diamond"],
	["orange", b, "orange"],
	["grapes", c, "grapes"],
	["orange", d, "orange"],
	["bell", e, "bell"],
];

test("three and five in a row pay by the table", () => {
	assert.equal(evaluate(middleRow("cherry", "cherry", "cherry", "lemon", "lemon")).win, 5);
	assert.equal(evaluate(middleRow("cherry", "cherry", "cherry", "cherry", "cherry")).win, 15);
	assert.equal(evaluate(middleRow("cherry", "cherry", "lemon", "cherry", "cherry")).win, 0);
});

test("a wild stands in for the symbol of the line", () => {
	const { lines, win } = evaluate(middleRow("cherry", "wild", "cherry", "lemon", "lemon"));

	assert.deepEqual(lines, [{ line: 1, symbol: "cherry", count: 3, win: 5 }]);
	assert.equal(win, 5);
});

test("scatters pay anywhere and give free spins", () => {
	const grid: Grid = [
		["scatter", "cherry", "diamond"],
		["orange", "scatter", "orange"],
		["grapes", "lemon", "scatter"],
		["orange", "lemon", "orange"],
		["bell", "lemon", "bell"],
	];
	const { lines, win, freeSpins } = evaluate(grid);

	assert.deepEqual({ lines, win, freeSpins }, { lines: [], win: 10, freeSpins: 10 });
});

test("credits are rounded down and capped", () => {
	assert.equal(toCredits(5, 100), 50);
	assert.equal(toCredits(5, 1), 0);
	assert.equal(toCredits(1e9, 100), 500_000);
});
