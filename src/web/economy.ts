import { findCustomRole } from "@/helpers/economy/custom-role.js";
import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { getGoal, getGoalBonus, givenBy, maxPerMember, topEntries } from "@/helpers/economy/goal.js";
import { currentJob, JOB_IDS, JOBS, knowsJob, shiftPay } from "@/helpers/economy/jobs.js";
import { countTickets, getLastLottery, getLottery, getPrize } from "@/helpers/economy/lottery.js";
import { FISH, isFish } from "@/helpers/economy/fish.js";
import { getLots, MAX_LOTS, sellableGoods } from "@/helpers/economy/market.js";
import { MARKET_FEE, marketFee, MAX_PRICE, minBid } from "@/helpers/economy/market-price.js";
import { currentPet, feedPrice, findPet, isFull, PET_IDS, petBonuses, PETS, satiety } from "@/helpers/economy/pets.js";
import {
	activeEffects,
	getShopItems,
	heldQuantity,
	isInventoryItem,
	sellPrice,
	ShopItem,
} from "@/helpers/economy/shop.js";
import { BACKGROUND_IDS, BACKGROUNDS } from "@/helpers/profile/backgrounds.js";
import { FRAME_IDS, FRAMES } from "@/helpers/profile/card.js";
import { COLOR_PRICE, defaultColor, getStyle, ownsBackground, ownsColor, ownsFrame } from "@/helpers/profile/style.js";
import { loadTitles, ownsTitle, TITLE_IDS, titleProgress, TITLES } from "@/helpers/profile/titles.js";
import { EconomySettings } from "@/models/GuildModel.js";
import { IMemberSchema } from "@/models/MemberModel.js";
import { Guild, GuildMember, PermissionFlagsBits } from "discord.js";
import { FastifyRequest } from "fastify";
import { getSendableChannel } from "./channels.js";
import { getActor } from "./member.js";
import { getPeople } from "./people.js";

const GOAL_TOP = 5;
const MAX_TRANSACTIONS = 20;
const COMMANDS = ["daily", "work", "rob"] as const;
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

const toHex = (color: number) => `#${color.toString(16).padStart(6, "0")}`;

const serializeRole = async (
	member: GuildMember,
	{ roleStyle }: Pick<IMemberSchema, "roleStyle">,
	{ enabled, price, days }: EconomySettings["role"],
) => {
	if (!enabled) return null;

	const custom = await findCustomRole(member.guild, member.id);

	return {
		price,
		days,
		owned: custom && {
			name: custom.role.name,
			color: custom.role.hexColor,
			expiresAt: custom.entry.expiresAt.getTime(),
		},
		last: roleStyle && { name: roleStyle.name, color: toHex(roleStyle.color) },
	};
};

/** A lottery from the dashboard has no channel of its own, so it takes the one of the last lottery */
export const getLotteryChannel = async (guild: Guild) => {
	const lottery = (await getLottery(guild.id)) ?? (await getLastLottery(guild.id));

	return lottery ? getSendableChannel(guild, lottery.channelId) : null;
};

const serializeLottery = async ({ guild, id }: GuildMember, settings: EconomySettings["lottery"]) => {
	if (!settings.enabled) return null;

	const [lottery, last, channel] = await Promise.all([
		getLottery(guild.id),
		getLastLottery(guild.id),
		getLotteryChannel(guild),
	]);
	const winner = last?.winnerId ? await guild.members.fetch(last.winnerId).catch(() => null) : null;
	const { ticketPrice, fee } = lottery ?? settings;

	return {
		ticketPrice,
		fee,
		maxTickets: settings.maxTickets,
		days: settings.days,
		canStart: !!channel,
		channel: channel?.permissionsFor(id)?.has(PermissionFlagsBits.ViewChannel) ? channel.name : null,
		current: lottery && {
			channelId: lottery.channelId,
			prize: getPrize(lottery),
			sold: countTickets(lottery.entries),
			members: lottery.entries.length,
			mine: lottery.entries.find(entry => entry.userId === id)?.tickets ?? 0,
			drawsAt: lottery.drawsAt.getTime(),
		},
		last: last && winner && { name: winner.displayName, prize: last.prize },
	};
};

const serializeGoal = async ({ guild, id }: GuildMember) => {
	const [goal, bonus] = await Promise.all([getGoal(guild.id), getGoalBonus(guild.id)]);
	const active = bonus && { percent: bonus.reward.percent, until: bonus.bonusUntil!.getTime() };
	if (!goal) return { current: null, bonus: active };

	const { percent, days, roleId, text } = goal.reward;
	const role = roleId ? guild.roles.cache.get(roleId) : null;
	const top = await Promise.all(
		topEntries(goal, GOAL_TOP).map(async ({ userId, amount }) => {
			const member = await guild.members.fetch(userId).catch(() => null);

			return {
				id: userId,
				name: member?.displayName ?? userId,
				avatar: member?.displayAvatarURL({ size: 64 }) ?? null,
				amount,
			};
		}),
	);

	return {
		bonus: active,
		current: {
			title: goal.title,
			channelId: goal.channelId,
			target: goal.target,
			collected: goal.collected,
			max: maxPerMember(goal),
			mine: givenBy(goal, id),
			endsAt: goal.endsAt?.getTime() ?? null,
			members: goal.entries.length,
			reward: { percent, days, role: role ? { name: role.name, color: role.hexColor } : null, text },
			top,
		},
	};
};

/** The dashboard translates fish itself, items only have the name from the shop */
const serializeGoods = (id: string, items: ShopItem[]) => {
	const [type, key] = id.split(":");
	if (type === "fish" && isFish(key)) return { id, emoji: FISH[key].emoji, fish: key, name: null };

	const item = items.find(({ _id }) => _id.toString() === key);

	return item ? { id, emoji: item.emoji, fish: null, name: item.name } : null;
};

const serializeMarket = async (
	{ guild, id }: GuildMember,
	memberData: Pick<IMemberSchema, "fish" | "inventory">,
	items: ShopItem[],
) => {
	const lots = await getLots(guild.id);
	const sellers = await getPeople(
		guild,
		lots.map(lot => lot.sellerId),
	);

	return {
		fee: MARKET_FEE,
		maxLots: MAX_LOTS,
		maxPrice: MAX_PRICE,
		lots: lots.flatMap(lot => {
			const goods = serializeGoods(lot.goods, items);
			if (!goods) return [];

			const price = lot.bid || lot.price;

			return {
				id: lot._id.toString(),
				goods,
				quantity: lot.quantity,
				auction: lot.auction,
				price,
				hasBid: lot.bid > 0,
				minBid: minBid(lot),
				payout: price - marketFee(price),
				seller: sellers.get(lot.sellerId)!,
				own: lot.sellerId === id,
				leading: lot.bidderId === id,
				endsAt: lot.endsAt.getTime(),
			};
		}),
		/** What the member can sell */
		goods: sellableGoods(memberData).flatMap(entry => {
			const goods = serializeGoods(entry.goods, items);

			return goods ? { ...goods, quantity: entry.quantity } : [];
		}),
	};
};

const serializeCard = (stats: Awaited<ReturnType<typeof loadTitles>>) => {
	const memberData = stats.member;
	return {
		style: getStyle(memberData),
		defaultColor: defaultColor(),
		color: { price: COLOR_PRICE, owned: ownsColor(memberData) },
		backgrounds: BACKGROUND_IDS.map(id => ({
			id,
			price: BACKGROUNDS[id].price,
			owned: ownsBackground(memberData, id),
		})),
		frames: FRAME_IDS.map(id => ({ id, price: FRAMES[id].price, owned: ownsFrame(memberData, id) })),
		titles: TITLE_IDS.map(id => ({
			id,
			emoji: TITLES[id].emoji,
			price: TITLES[id].price,
			owned: ownsTitle(memberData, id),
			/** Null for the ones that are bought */
			progress: titleProgress(stats, id),
		})),
	};
};

/** Everything the economy tab shows. Every action there answers with it, so the page updates at once */
export const getEconomy = async (req: FastifyRequest) => {
	const member = (await getActor(req))!;
	const [stats, items, settings] = await Promise.all([
		loadTitles(req.guild.id, member.id),
		getShopItems(req.guild.id),
		getEconomySettings(req.guild.id),
	]);
	const memberData = stats.member;
	const [role, lottery, goal, market] = await Promise.all([
		serializeRole(member, memberData, settings.role),
		serializeLottery(member, settings.lottery),
		serializeGoal(member),
		serializeMarket(member, memberData, items),
	]);
	const job = currentJob(memberData);
	const activePet = currentPet(memberData)?.kind;

	return {
		money: memberData.money,
		bank: memberData.bank,
		level: memberData.level,
		jobs: JOB_IDS.map(id => {
			const { emoji, price, level } = JOBS[id];
			const pay = shiftPay(id, settings.work.pay);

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
		/** Null when the server turned them off */
		role,
		lottery,
		goal,
		market,
		card: serializeCard(stats),
		commands: COMMANDS.filter(name => settings[name].enabled).map(name => ({
			name,
			readyAt: memberData.cooldowns[name] ?? 0,
		})),
		dailyStreak: memberData.dailyStreak,
		transactions: [...memberData.transactions]
			.sort((a, b) => b.date - a.date)
			.slice(0, MAX_TRANSACTIONS)
			.map(({ user, amount, date, type }) => ({ user, amount, date, type })),
	};
};
