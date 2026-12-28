import assert from "node:assert/strict";
import { test } from "node:test";
import { BAITS, FISH, FISH_IDS, luckOf, RARITIES, RARITY_IDS, rollFish } from "../src/helpers/economy/fish.js";

/** Average price of a catch, counted from evenly spread rolls instead of random ones */
const averagePrice = (luck: number) => {
	const steps = 20_000;
	let sum = 0;
	for (let i = 0; i < steps; i++) {
		const rolls = [(i + 0.5) / steps, (i * 0.618) % 1, 0];
		sum += FISH[rollFish(luck, () => rolls.shift()!).kind].price;
	}

	return sum / steps;
};

test("every rarity has fish and the chances add up to 100%", () => {
	for (const id of RARITY_IDS) assert.ok(FISH_IDS.some(fish => FISH[fish].rarity === id));

	const total = RARITY_IDS.reduce((sum, id) => sum + RARITIES[id].weight, 0);
	assert.ok(Math.abs(total - 100) < 1e-9);
});

test("the lowest and highest rolls give the first and last fish", () => {
	assert.deepEqual(
		rollFish(1, () => 0),
		{ kind: "boot", grams: 400 },
	);
	assert.equal(rollFish(1, () => 0.9999).kind, "kraken");
});

test("better rods catch pricier fish", () => {
	assert.ok(averagePrice(luckOf("carbon", "bread")) > averagePrice(luckOf("stick", "bread")));
});

test("paid bait doesn't earn more than it costs", () => {
	for (const id of ["worm", "lure"] as const)
		for (const rod of ["stick", "carbon"] as const) {
			const extra = averagePrice(luckOf(rod, id)) - averagePrice(luckOf(rod, "bread"));
			assert.ok(extra > 0 && extra < BAITS[id].price, `${rod} with ${id}: ${extra}`);
		}
});
