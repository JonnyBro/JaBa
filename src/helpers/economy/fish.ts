type Rarity = {
	emoji: string;
	/** Chance in percent with the free rod and bait */
	weight: number;
	/** How much luck changes the chance: weight * luck ** power */
	power: number;
};

export const RARITIES = {
	trash: { emoji: "🗑️", weight: 25, power: -1 },
	common: { emoji: "⚪", weight: 45, power: 0 },
	uncommon: { emoji: "🟢", weight: 20, power: 0.5 },
	rare: { emoji: "🔵", weight: 8, power: 1 },
	epic: { emoji: "🟣", weight: 1.8, power: 1.5 },
	legendary: { emoji: "🟡", weight: 0.2, power: 2 },
} as const satisfies Record<string, Rarity>;

export type RarityId = keyof typeof RARITIES;

export const RARITY_IDS = Object.keys(RARITIES) as RarityId[];

type Fish = { emoji: string; rarity: RarityId; price: number; grams: [min: number, max: number] };

export const FISH = {
	boot: { emoji: "👢", rarity: "trash", price: 1, grams: [400, 1500] },
	can: { emoji: "🥫", rarity: "trash", price: 1, grams: [50, 400] },
	router: { emoji: "📡", rarity: "trash", price: 2, grams: [200, 600] },
	roach: { emoji: "🐟", rarity: "common", price: 8, grams: [50, 700] },
	perch: { emoji: "🐟", rarity: "common", price: 10, grams: [100, 1500] },
	crucian: { emoji: "🐟", rarity: "common", price: 10, grams: [100, 2000] },
	bream: { emoji: "🐟", rarity: "common", price: 12, grams: [300, 4000] },
	herring: { emoji: "🐟", rarity: "common", price: 12, grams: [200, 900] },
	pike: { emoji: "🐟", rarity: "uncommon", price: 30, grams: [800, 12_000] },
	carp: { emoji: "🐟", rarity: "uncommon", price: 30, grams: [1000, 15_000] },
	catfish: { emoji: "🐟", rarity: "uncommon", price: 35, grams: [2000, 40_000] },
	puffer: { emoji: "🐡", rarity: "uncommon", price: 25, grams: [200, 3000] },
	eel: { emoji: "⚡", rarity: "rare", price: 100, grams: [1000, 20_000] },
	squid: { emoji: "🦑", rarity: "rare", price: 90, grams: [500, 15_000] },
	sturgeon: { emoji: "🐟", rarity: "rare", price: 110, grams: [5000, 80_000] },
	octopus: { emoji: "🐙", rarity: "epic", price: 350, grams: [3000, 50_000] },
	shark: { emoji: "🦈", rarity: "epic", price: 450, grams: [40_000, 900_000] },
	goldfish: { emoji: "🐠", rarity: "legendary", price: 2000, grams: [50, 300] },
	kraken: { emoji: "🌊", rarity: "legendary", price: 3000, grams: [500_000, 5_000_000] },
} as const satisfies Record<string, Fish>;

export type FishId = keyof typeof FISH;

export const FISH_IDS = Object.keys(FISH) as FishId[];

export const isFish = (id: unknown): id is FishId => typeof id === "string" && Object.hasOwn(FISH, id);

/** Bought one after another, the first one is free */
export const RODS = {
	stick: { emoji: "🪵", price: 0, luck: 1 },
	bamboo: { emoji: "🎋", price: 5000, luck: 1.15 },
	spinning: { emoji: "🎣", price: 20_000, luck: 1.3 },
	carbon: { emoji: "🚀", price: 60_000, luck: 1.5 },
} as const;

export type RodId = keyof typeof RODS;

export const ROD_IDS = Object.keys(RODS) as RodId[];

/** The first one is free and never runs out. The paid ones cost more than they earn, they're for the collection */
export const BAITS = {
	bread: { emoji: "🍞", price: 0, luck: 0 },
	worm: { emoji: "🪱", price: 10, luck: 0.2 },
	lure: { emoji: "✨", price: 40, luck: 0.5 },
} as const;

export type BaitId = keyof typeof BAITS;
export type PaidBait = Exclude<BaitId, "bread">;

export const BAIT_IDS = Object.keys(BAITS) as BaitId[];
export const PAID_BAITS = BAIT_IDS.filter((id): id is PaidBait => id !== "bread");

export const isBait = (id: unknown): id is BaitId => typeof id === "string" && Object.hasOwn(BAITS, id);
export const isPaidBait = (id: unknown): id is PaidBait => isBait(id) && id !== "bread";

export const luckOf = (rod: RodId, bait: BaitId) => RODS[rod].luck + BAITS[bait].luck;

const rarityWeight = (id: RarityId, luck: number) => RARITIES[id].weight * luck ** RARITIES[id].power;

export const rollFish = (luck: number, random = Math.random) => {
	let roll = random() * RARITY_IDS.reduce((sum, id) => sum + rarityWeight(id, luck), 0);
	const rarity = RARITY_IDS.find(id => (roll -= rarityWeight(id, luck)) < 0) ?? "common";

	const kinds = FISH_IDS.filter(id => FISH[id].rarity === rarity);
	const kind = kinds[Math.floor(random() * kinds.length)];
	const [min, max] = FISH[kind].grams;

	// Squared, so that big ones are rare
	return { kind, grams: Math.round(min + (max - min) * random() ** 2) };
};
