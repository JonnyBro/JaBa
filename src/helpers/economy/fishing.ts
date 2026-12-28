import { claimCooldown, transaction, updateMember } from "@/helpers/economy/economy.js";
import {
	BaitId,
	BAITS,
	FISH,
	FishId,
	isBait,
	isFish,
	luckOf,
	PaidBait,
	ROD_IDS,
	RodId,
	RODS,
	rollFish,
} from "@/helpers/economy/fish.js";
import { Catch, IMemberSchema } from "@/models/MemberModel.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import { QueryFilter, Types } from "mongoose";

/** Longer than any bite, so nobody has two lines in the water */
const COOLDOWN = 5 * 60 * 1000;
export const BAIT_PACK = 10;

type MemberRef = { _id: Types.ObjectId } & Pick<IMemberSchema, "guildID">;
type FishingData = Pick<IMemberSchema, "fishing">;
type FishData = Pick<IMemberSchema, "fish">;

export const currentRod = ({ fishing }: FishingData): RodId => ROD_IDS.find(id => id === fishing.rod) ?? "stick";

export const nextRod = (member: FishingData): RodId | undefined => ROD_IDS[ROD_IDS.indexOf(currentRod(member)) + 1];

/** Back to bread when the chosen bait runs out */
export const currentBait = ({ fishing }: FishingData): BaitId =>
	isBait(fishing.bait) && fishing.bait !== "bread" && fishing.baits[fishing.bait] > 0 ? fishing.bait : "bread";

const heldFish = ({ fish }: FishData) =>
	fish.filter((entry): entry is Catch & { kind: FishId } => isFish(entry.kind) && entry.held > 0);

export const basket = (member: FishData) => {
	const held = heldFish(member);

	return {
		count: held.reduce((sum, entry) => sum + entry.held, 0),
		price: held.reduce((sum, entry) => sum + entry.held * FISH[entry.kind].price, 0),
	};
};

/** Takes the bait and starts the cooldown. Returns the luck for this cast, null if it's too early */
export const castLine = async (member: MemberRef & FishingData) => {
	const bait = currentBait(member);
	const path = `fishing.baits.${bait}`;
	const claimed = await claimCooldown(
		member,
		"fishing",
		Date.now() + COOLDOWN,
		bait === "bread" ? {} : { $inc: { [path]: -1 } },
		bait === "bread" ? {} : { [path]: { $gte: 1 } },
	);

	return claimed ? luckOf(currentRod(member), bait) : null;
};

/** Fish from the market goes to the basket, the collection only counts what the member caught */
export const giveFish = async (member: Pick<MemberRef, "_id">, kind: string, quantity: number) => {
	const increase = () =>
		updateMember({ _id: member._id, "fish.kind": kind } as QueryFilter<IMemberSchema>, {
			$inc: { "fish.$.held": quantity },
		});
	if ((await increase()).modifiedCount) return;

	const added = await updateMember({ _id: member._id, "fish.kind": { $ne: kind } } as QueryFilter<IMemberSchema>, {
		$push: { fish: { kind, held: quantity, caught: 0, best: 0 } },
	});
	// Someone has just added the same fish
	if (!added.modifiedCount) await increase();
};

export const catchFish = async (member: MemberRef & FishData, luck: number) => {
	const { kind, grams } = rollFish(luck);
	const known = member.fish.find(entry => entry.kind === kind);

	await giveFish(member, kind, 1);
	await updateMember({ _id: member._id, "fish.kind": kind } as QueryFilter<IMemberSchema>, {
		$inc: { "fish.$.caught": 1 },
		$max: { "fish.$.best": grams },
	});

	// Bought fish has an entry too, but with nothing caught
	return { kind, grams, isNew: !known?.caught, isRecord: !!known?.caught && grams > known.best };
};

/** Returns the credits for the whole basket, 0 if it's empty or has just changed */
export const sellFish = async (member: MemberRef & FishData, label: string) => {
	const { price } = basket(member);
	if (!price) return 0;

	const result = await updateMember(
		{
			_id: member._id,
			fish: { $size: member.fish.length },
			$and: member.fish.map(({ kind, held }) => ({ fish: { $elemMatch: { kind, held } } })),
		} as QueryFilter<IMemberSchema>,
		{
			$inc: { money: price },
			$set: { "fish.$[].held": 0 },
			$push: { transactions: transaction(label, price, "got") },
		},
	);
	if (!result.modifiedCount) return 0;

	recordCredits(member.guildID, "fishing", price);

	return price;
};

export const buyRod = async (member: MemberRef, id: RodId, label: string) => {
	const { price } = RODS[id];
	const previous = ROD_IDS[ROD_IDS.indexOf(id) - 1];
	const result = await updateMember(
		{
			_id: member._id,
			money: { $gte: price },
			// Members from before fishing don't have the field yet, null finds them
			"fishing.rod": previous === "stick" ? { $in: ["stick", null] } : previous,
		} as QueryFilter<IMemberSchema>,
		{
			$inc: { money: -price },
			$set: { "fishing.rod": id },
			$push: { transactions: transaction(label, price, "send") },
		},
	);
	if (!result.modifiedCount) return false;

	recordCredits(member.guildID, "fishing", -price);

	return true;
};

export const baitPrice = (id: PaidBait) => BAITS[id].price * BAIT_PACK;

/** The new bait is used right away */
export const buyBait = async (member: MemberRef, id: PaidBait, label: string) => {
	const price = baitPrice(id);
	const result = await updateMember(
		{ _id: member._id, money: { $gte: price } },
		{
			$inc: { money: -price, [`fishing.baits.${id}`]: BAIT_PACK },
			$set: { "fishing.bait": id },
			$push: { transactions: transaction(label, price, "send") },
		},
	);
	if (!result.modifiedCount) return false;

	recordCredits(member.guildID, "fishing", -price);

	return true;
};

export const chooseBait = (member: MemberRef, id: BaitId) =>
	updateMember({ _id: member._id }, { $set: { "fishing.bait": id } });
