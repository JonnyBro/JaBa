import { transaction, updateMember } from "@/helpers/economy/economy.js";
import { translateContext } from "@/helpers/functions.js";
import { IMemberSchema, Pet } from "@/models/MemberModel.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import { Interaction } from "discord.js";
import { QueryFilter, Types } from "mongoose";

const DAY = 24 * 60 * 60 * 1000;
/** A fuller pet doesn't eat, so nobody pays for a couple of crumbs */
const FULL = 0.9;

export const MAX_PET_NAME = 24;

/** Percents: extra pay for /work and /daily, chance to scare off a robber */
type Bonuses = { work?: number; daily?: number; guard?: number };
export type BonusType = keyof Bonuses;

type PetKind = {
	emoji: string;
	price: number;
	level: number;
	/** Price of the food for a whole day */
	food: number;
	bonus: Bonuses;
};

export const PETS = {
	hamster: { emoji: "🐹", price: 5000, level: 0, food: 40, bonus: { work: 5 } },
	parrot: { emoji: "🦜", price: 10_000, level: 0, food: 80, bonus: { daily: 25 } },
	cat: { emoji: "🐱", price: 15_000, level: 0, food: 100, bonus: { work: 10 } },
	dog: { emoji: "🐶", price: 20_000, level: 0, food: 200, bonus: { guard: 50 } },
	dragon: { emoji: "🐲", price: 150_000, level: 20, food: 400, bonus: { work: 20, guard: 60 } },
} as const satisfies Record<string, PetKind>;

export type PetId = keyof typeof PETS;
export type OwnedPet = Pet & { kind: PetId };

export const PET_IDS = Object.keys(PETS) as PetId[];

export const isPet = (id: unknown): id is PetId => typeof id === "string" && Object.hasOwn(PETS, id);

export const petBonuses = (id: PetId) => Object.entries(PETS[id].bonus) as [BonusType, number][];

export const findPet = (member: Pick<IMemberSchema, "pets">, id: PetId) =>
	member.pets.find((pet): pet is OwnedPet => pet.kind === id);

export const currentPet = (member: Pick<IMemberSchema, "pet" | "pets">) =>
	isPet(member.pet) ? findPet(member, member.pet) : undefined;

/** From 0 to 1, a hungry pet stays with its owner but doesn't help */
export const satiety = (pet: Pet) => Math.min(Math.max((pet.fedUntil - Date.now()) / DAY, 0), 1);

export const isFull = (pet: Pet) => satiety(pet) > FULL;

export const feedPrice = (pet: OwnedPet) => Math.ceil(PETS[pet.kind].food * (1 - satiety(pet)));

export const petLabel = async (context: Interaction, pet: OwnedPet) =>
	`${PETS[pet.kind].emoji} ${pet.name ?? (await translateContext(context, `economy/pets:NAMES:${pet.kind}`))}`;

/** The name shows up in public messages, so mentions, links and markdown can't get into it */
export const cleanPetName = (name: string) =>
	name
		.replace(/[^\p{L}\p{M}\p{N} '-]/gu, "")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, MAX_PET_NAME) || null;

type MemberRef = { _id: Types.ObjectId };
type Buyer = MemberRef & Pick<IMemberSchema, "guildID">;

/** One update, so a double click can't charge twice */
export const buyPet = async (member: Buyer, id: PetId, label: string) => {
	const { price, level } = PETS[id];
	const result = await updateMember(
		{
			_id: member._id,
			money: { $gte: price },
			level: { $gte: level },
			"pets.kind": { $ne: id },
		} as QueryFilter<IMemberSchema>,
		{
			$inc: { money: -price },
			$set: { pet: id },
			$push: {
				pets: { kind: id, name: null, fedUntil: Date.now() + DAY },
				transactions: transaction(label, price, "send"),
			},
		},
	);

	if (!result.modifiedCount) return false;

	recordCredits(member.guildID, "pets", -price);

	return true;
};

export const switchPet = (member: MemberRef, id: PetId) =>
	updateMember({ _id: member._id, "pets.kind": id } as QueryFilter<IMemberSchema>, { $set: { pet: id } });

export const feedPet = async (member: Buyer, pet: OwnedPet, price: number, label: string) => {
	const result = await updateMember(
		{
			_id: member._id,
			money: { $gte: price },
			pets: { $elemMatch: { kind: pet.kind, fedUntil: pet.fedUntil } },
		},
		{
			$inc: { money: -price },
			$set: { "pets.$.fedUntil": Date.now() + DAY },
			$push: { transactions: transaction(label, price, "send") },
		},
	);

	if (!result.modifiedCount) return false;

	recordCredits(member.guildID, "pets", -price);

	return true;
};

export const renamePet = (member: MemberRef, id: PetId, name: string | null) =>
	updateMember({ _id: member._id, "pets.kind": id } as QueryFilter<IMemberSchema>, { $set: { "pets.$.name": name } });

/** Extra credits from the current pet and a line about it for the reply */
export const getPetBonus = async (
	context: Interaction,
	member: Pick<IMemberSchema, "pet" | "pets">,
	type: "work" | "daily",
	amount: number,
) => {
	const pet = currentPet(member);
	const percent = pet && (PETS[pet.kind].bonus as Bonuses)[type];
	if (!pet || !percent) return { bonus: 0, line: null };

	const label = await petLabel(context, pet);
	if (!satiety(pet))
		return { bonus: 0, line: await translateContext(context, "economy/pets:HUNGRY", { pet: label }) };

	const bonus = Math.round((amount * percent) / 100);
	return { bonus, line: await translateContext(context, "economy/pets:HELPED", { pet: label, bonus }) };
};

/** The pet that scared the robber off, if there is one and it got lucky */
export const rollGuard = (member: Pick<IMemberSchema, "pet" | "pets">) => {
	const pet = currentPet(member);
	const chance = pet && (PETS[pet.kind].bonus as Bonuses).guard;

	return pet && chance && satiety(pet) && Math.random() * 100 < chance ? pet : null;
};
