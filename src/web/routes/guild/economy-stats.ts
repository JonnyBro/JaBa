import { ensureMembers } from "@/helpers/members-cache.js";
import EconomyFlowModel, { CREDIT_SOURCES, MAX_ECONOMY_STATS_DAYS } from "@/models/EconomyFlowModel.js";
import MemberModel from "@/models/MemberModel.js";
import { DAY, flushEconomyStats, today } from "@/services/economy-stats/index.js";
import { Guild } from "discord.js";
import { FastifyInstance } from "fastify";
import { send } from "../../utils.js";

const DEFAULT_DAYS = 30;
const RICHEST = 10;

/** Counts the same people as the leaderboards: bots and members who left are skipped */
const getTotals = async (guild: Guild) => {
	await ensureMembers(guild);

	const docs = await MemberModel.find({ guildID: guild.id }, { id: 1, money: 1, bank: 1 }).lean();
	const present = docs.filter(doc => {
		const member = guild.members.cache.get(doc.id);
		return member && !member.user.bot;
	});

	const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
	const cash = sum(present.map(doc => doc.money ?? 0));
	const bank = sum(present.map(doc => doc.bank ?? 0));
	const balances = present
		.map(doc => (doc.money ?? 0) + (doc.bank ?? 0))
		.filter(Boolean)
		.sort((a, b) => b - a);

	return {
		cash,
		bank,
		holders: balances.length,
		average: balances.length ? Math.round((cash + bank) / balances.length) : 0,
		/** Percent of all credits that the richest members have */
		richestShare: balances.length ? Math.round((sum(balances.slice(0, RICHEST)) / (cash + bank)) * 100) : 0,
	};
};

export default async function economyStatsRoutes(fastify: FastifyInstance) {
	fastify.get("/economy/stats", async (req, reply) => {
		const requested = Math.floor(Number((req.query as { days?: string }).days)) || DEFAULT_DAYS;
		const days = Math.min(Math.max(requested, 1), MAX_ECONOMY_STATS_DAYS);
		const since = today() - (days - 1) * DAY;

		await flushEconomyStats();

		const [totals, flows] = await Promise.all([
			getTotals(req.guild),
			EconomyFlowModel.find({ guildId: req.guild.id, day: { $gte: new Date(since) } }).lean(),
		]);

		const sumOf = (entries: typeof flows) => ({
			earned: entries.reduce((sum, entry) => sum + entry.earned, 0),
			spent: entries.reduce((sum, entry) => sum + entry.spent, 0),
		});

		return send(reply, {
			days,
			totals,
			...sumOf(flows),
			daily: Array.from({ length: days }, (_, i) => {
				const day = since + i * DAY;
				return { day, ...sumOf(flows.filter(entry => entry.day.getTime() === day)) };
			}),
			sources: CREDIT_SOURCES.map(source => ({
				source,
				...sumOf(flows.filter(entry => entry.source === source)),
			}))
				.filter(entry => entry.earned || entry.spent)
				.sort((a, b) => b.earned + b.spent - a.earned - a.spent),
		});
	});
}
