import { getRanks } from "@/helpers/economy/economy.js";
import { getXpForNextLevel } from "@/helpers/functions.js";
import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { currentJob, JOBS, shiftPay } from "@/helpers/economy/jobs.js";
import { currentPet, PETS, satiety } from "@/helpers/economy/pets.js";
import { activeEffects, getShopItems } from "@/helpers/economy/shop.js";
import { getStyle } from "@/helpers/profile/style.js";
import { getWarnSettings, isActive, shortId } from "@/helpers/moderation/warns.js";
import WarnModel from "@/models/WarnModel.js";
import useClient from "@/utils/use-client.js";
import { FastifyInstance } from "fastify";
import { fail, send } from "../../utils.js";

const MAX_TRANSACTIONS = 20;

export default async function meRoutes(fastify: FastifyInstance) {
	fastify.get("/me", async (req, reply) => {
		const client = useClient();
		const guild = req.guild;
		const userId = req.session.user!.id;

		const member = await guild.members.fetch(userId).catch(() => null);
		if (!member) return fail(reply, 404, "You're not on this server");

		const [memberData, userData, shopItems, ranks, warns, warnSettings] = await Promise.all([
			client.getMemberData(guild.id, userId),
			client.getUserData(userId),
			getShopItems(guild.id),
			getRanks(guild, userId),
			WarnModel.find({ guildId: guild.id, userId, removedAt: null }).sort({ createdAt: -1 }).lean(),
			getWarnSettings(guild.id),
		]);

		const shopById = new Map(shopItems.map(item => [item._id.toString(), item]));
		const inventory = memberData.inventory
			.map(entry => ({ item: shopById.get(entry.item.toString()), quantity: entry.quantity }))
			.filter(entry => entry.item && entry.quantity > 0)
			.map(({ item, quantity }) => ({
				id: item!._id.toString(),
				name: item!.name,
				emoji: item!.emoji ?? null,
				description: item!.description || null,
				type: item!.type,
				quantity,
			}));

		const job = currentJob(memberData);
		const { work } = await getEconomySettings(req.guild.id);
		const activePet = currentPet(memberData);
		const pet = activePet && {
			id: activePet.kind,
			emoji: PETS[activePet.kind].emoji,
			name: activePet.name,
			satiety: satiety(activePet),
			fedUntil: activePet.fedUntil,
		};

		return send(reply, {
			displayName: member.displayName,
			hasCard: !!getStyle(memberData).background,
			avatar: member.displayAvatarURL({ size: 256 }),
			joinedAt: member.joinedTimestamp,
			money: memberData.money,
			bank: memberData.bank,
			level: memberData.level,
			exp: memberData.exp,
			nextLevelExp: getXpForNextLevel(memberData.level),
			ranks,
			activity: {
				voice: memberData.voiceMinutes,
				stream: memberData.streamMinutes,
				camera: memberData.cameraMinutes,
				invites: memberData.invites,
			},
			dailyStreak: memberData.dailyStreak ?? 0,
			cooldowns: {
				daily: memberData.cooldowns.daily ?? 0,
				work: memberData.cooldowns.work ?? 0,
				rob: memberData.cooldowns.rob ?? 0,
			},
			inventory,
			effects: activeEffects(memberData),
			job: { id: job, emoji: JOBS[job].emoji, pay: shiftPay(job, work.pay) },
			pet: pet ?? null,
			transactions: [...memberData.transactions]
				.sort((a, b) => b.date - a.date)
				.slice(0, MAX_TRANSACTIONS)
				.map(({ user, amount, date, type }) => ({ user, amount, date, type })),
			warns: warns
				.filter(warn => isActive(warn, warnSettings))
				.map(warn => ({ id: shortId(warn), reason: warn.reason, createdAt: warn.createdAt.getTime() })),
			registeredAt: memberData.registeredAt,
			rep: userData.rep,
		});
	});
}
