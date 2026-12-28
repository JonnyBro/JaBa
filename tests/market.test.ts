import assert from "node:assert/strict";
import { test } from "node:test";
import { marketFee, minBid } from "../src/helpers/economy/market-price.js";

test("the first bid can be equal to the starting price, the next ones are higher", () => {
	assert.equal(minBid({ price: 100, bid: 0 }), 100);
	assert.equal(minBid({ price: 100, bid: 100 }), 105);
	assert.equal(minBid({ price: 1, bid: 1 }), 2);
});

test("the fee is rounded up and never takes more than the price", () => {
	assert.equal(marketFee(1000), 50);
	assert.equal(marketFee(101), 6);
	assert.equal(marketFee(1), 1);
});
