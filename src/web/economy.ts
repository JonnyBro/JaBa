import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { currentJob, JOB_IDS, JOBS, knowsJob, shiftPay } from "@/helpers/economy/jobs.js";
import { currentPet, feedPrice, findPet, isFull, PET_IDS, petBonuses, PETS, satiety } from "@/helpers/economy/pets.js";
import {
	activeEffects,
	getShopItems,
	heldQuantity,
	isInventoryItem,
	sellPrice,
	ShopItem,
} from "@/helpers/economy/shop.js";
import useClient from "@/utils/use-client.js";
import { GuildMember } from "discord.js";
import { FastifyRequest } from "fastify";
import { getActor } from "./member.js";

const HOUR = 60 * 60 * 1000;

const serializeItem = (item: ShopItem, member: GuildMember) => {
	const role = item.roleId ? member.guild.roles.cache.get(item.roleId) : null;

	return {
		id: item._id.toString(),
		name: item.name,
		description: item.description,
		emoji: item.emoji,
		type: item.type,
		price: item.price,
		role: role ? { name: role.name, color: role.hexColor } : null,
		durationHours: item.duration === null ? null : item.duration / HOUR,
		effect: item.effect,
		stock: item.stock,
		perUserLimit: item.perUserLimit,
		level: item.requiredLevel,
		sellPrice: isInventoryItem(item) && item.sellable ? sellPrice(item) : null,
		hasRole: item.type === "role" && !!role && member.roles.cache.has(role.id),
	};
};

/** Everything the economy tab shows. Every action there answers with it, so the page updates at once */
export const getEconomy = async (req: FastifyRequest) => {
	const member = (await getActor(req))!;
	const [memberData, items, { work }] = await Promise.all([
		useClient().getMemberData(req.guild.id, member.id),
		getShopItems(req.guild.id),
		getEconomySettings(req.guild.id),
	]);
	const job = currentJob(memberData);
	const activePet = currentPet(memberData)?.kind;

	return {
		money: memberData.money,
		bank: memberData.bank,
		level: memberData.level,
		jobs: JOB_IDS.map(id => {
			const { emoji, price, level } = JOBS[id];
			const pay = shiftPay(id, work.pay);

			return { id, emoji, price, level, pay, known: knowsJob(memberData, id), active: id === job };
		}),
		pets: PET_IDS.map(id => {
			const { emoji, price, level, food } = PETS[id];
			const pet = findPet(memberData, id);
			const owned = pet && {
				name: pet.name,
				satiety: satiety(pet),
				fedUntil: pet.fedUntil,
				full: isFull(pet),
				feedPrice: feedPrice(pet),
			};

			return {
				id,
				emoji,
				price,
				level,
				food,
				bonuses: petBonuses(id).map(([type, percent]) => ({ type, percent })),
				active: id === activePet,
				owned: owned ?? null,
			};
		}),
		shop: items
			.filter(item => item.enabled)
			.map(item => ({ ...serializeItem(item, member), held: heldQuantity(memberData, item._id) })),
		// Hidden items can't be bought anymore, but their owners keep them
		inventory: items
			.map(item => ({ ...serializeItem(item, member), held: heldQuantity(memberData, item._id) }))
			.filter(item => item.held > 0),
		effects: activeEffects(memberData),
	};
};
