import { Schema, Types, model } from "mongoose";

export interface Transaction {
	user: string;
	amount: number;
	date: number;
	type: string;
}

const transactionSchema = new Schema<Transaction>(
	{
		user: { type: String, required: true },
		amount: { type: Number, required: true },
		date: { type: Number, required: true },
		type: { type: String, required: true },
	},
	{ _id: false },
);

export interface InventoryEntry {
	item: Types.ObjectId;
	quantity: number;
}

const inventorySchema = new Schema<InventoryEntry>(
	{
		item: { type: Schema.Types.ObjectId, required: true, ref: "ShopItem" },
		quantity: { type: Number, required: true, min: 0 },
	},
	{ _id: false },
);

export interface Pet {
	kind: string;
	/** Given by the owner, null shows the name of the kind */
	name: string | null;
	fedUntil: number;
}

const petSchema = new Schema<Pet>(
	{
		kind: { type: String, required: true },
		name: { type: String, default: null },
		fedUntil: { type: Number, required: true },
	},
	{ _id: false },
);

export interface Fishing {
	rod: string;
	bait: string;
	baits: { worm: number; lure: number };
}

const fishingSchema = new Schema<Fishing>(
	{
		rod: { type: String, default: "stick" },
		bait: { type: String, default: "bread" },
		baits: {
			worm: { type: Number, default: 0, min: 0 },
			lure: { type: Number, default: 0, min: 0 },
		},
	},
	{ _id: false },
);

/** One kind of fish. It stays in the collection after the basket is sold */
export interface Catch {
	kind: string;
	/** In the basket now */
	held: number;
	caught: number;
	/** Weight of the biggest one in grams */
	best: number;
}

const catchSchema = new Schema<Catch>(
	{
		kind: { type: String, required: true },
		held: { type: Number, default: 0, min: 0 },
		caught: { type: Number, default: 0, min: 0 },
		best: { type: Number, default: 0, min: 0 },
	},
	{ _id: false },
);

/** Name and color of the last role bought in /role */
export interface RoleStyle {
	name: string;
	color: number;
}

const roleStyleSchema = new Schema<RoleStyle>(
	{
		name: { type: String, required: true },
		color: { type: Number, required: true },
	},
	{ _id: false },
);

/** How the picture in /profile looks, see helpers/profile */
export interface ProfileCard {
	background: string | null;
	frame: string;
	color: string | null;
	title: string | null;
}

const profileCardSchema = new Schema<ProfileCard>(
	{
		background: { type: String, default: null },
		frame: { type: String, default: "none" },
		color: { type: String, default: null },
		title: { type: String, default: null },
	},
	{ _id: false },
);

export interface IMemberSchema {
	id: string;
	guildID: string;
	money: number;
	bank: number;
	exp: number;
	level: number;
	/** Time in voice channels with other people */
	voiceMinutes: number;
	/** Parts of that time with a shared screen and with a camera */
	streamMinutes: number;
	cameraMinutes: number;
	/** Invited people who stayed, see helpers/community/invites */
	invites: number;
	/** Days when they caught the gingerbread man in the dashboard */
	gingerbreadDays: number;
	transactions: Transaction[];
	registeredAt: number;
	dailyStreak: number;
	cooldowns: {
		work: number;
		rob: number;
		daily: number;
		gingerbread: number;
		fishing: number;
	};
	/** The job /work uses, null is the free one */
	job: string | null;
	/** Jobs the member has paid the training for */
	jobs: string[];
	/** Kind of the pet that helps now, the others wait */
	pet: string | null;
	pets: Pet[];
	fishing: Fishing;
	fish: Catch[];
	/** Kept after the role expires, so the member can buy the same one again */
	roleStyle: RoleStyle | null;
	card: ProfileCard;
	/** Paid parts of the card like "background:snow" and earned titles like "title:veteran" */
	cardItems: string[];
	inventory: InventoryEntry[];
	/** Until when a consumable's effect lasts */
	effects: {
		robShield: number;
		workBoost: number;
	};
}

const cooldownSchema = new Schema(
	{
		work: { type: Number, default: 0 },
		rob: { type: Number, default: 0 },
		daily: { type: Number, default: 0 },
		gingerbread: { type: Number, default: 0 },
		fishing: { type: Number, default: 0 },
	},
	{ _id: false },
);

const effectsSchema = new Schema(
	{
		robShield: { type: Number, default: 0 },
		workBoost: { type: Number, default: 0 },
	},
	{ _id: false },
);

const memberSchema = new Schema<IMemberSchema>({
	id: { type: String, required: true },
	guildID: { type: String, required: true, ref: "Guild" },
	money: { type: Number, default: 0, min: 0 },
	bank: { type: Number, default: 0, min: 0 },
	exp: { type: Number, default: 0, min: 0 },
	level: { type: Number, default: 0, min: 0 },
	voiceMinutes: { type: Number, default: 0, min: 0 },
	streamMinutes: { type: Number, default: 0, min: 0 },
	cameraMinutes: { type: Number, default: 0, min: 0 },
	invites: { type: Number, default: 0, min: 0 },
	gingerbreadDays: { type: Number, default: 0, min: 0 },
	transactions: { type: [transactionSchema], default: [] },
	registeredAt: { type: Number, default: () => Date.now() },
	dailyStreak: { type: Number, default: 0, min: 0 },
	cooldowns: { type: cooldownSchema, default: () => ({ work: 0, rob: 0, daily: 0, gingerbread: 0, fishing: 0 }) },
	job: { type: String, default: null },
	jobs: { type: [String], default: [] },
	pet: { type: String, default: null },
	pets: { type: [petSchema], default: [] },
	fishing: { type: fishingSchema, default: () => ({}) },
	fish: { type: [catchSchema], default: [] },
	roleStyle: { type: roleStyleSchema, default: null },
	card: { type: profileCardSchema, default: () => ({}) },
	cardItems: { type: [String], default: [] },
	inventory: { type: [inventorySchema], default: [] },
	effects: { type: effectsSchema, default: () => ({ robShield: 0, workBoost: 0 }) },
});

// The unique index on id and guildID is made by a migration, it doesn't help to find everyone on one server
memberSchema.index({ guildID: 1 });

export default model<IMemberSchema>("Member", memberSchema);
