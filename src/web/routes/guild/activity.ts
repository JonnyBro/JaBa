import { lastDays } from "@/helpers/stats-days.js";
import ActivityModel, { ActivityKind } from "@/models/ActivityModel.js";
import { flushActivityStats } from "@/services/activity-stats/index.js";
import { FastifyInstance } from "fastify";
import { send } from "../../utils.js";

const TOP_CHANNELS = 10;

export default async function activityRoutes(fastify: FastifyInstance) {
	fastify.get("/activity", async (req, reply) => {
		const guild = req.guild;
		const days = lastDays((req.query as { days?: string }).days);

		await flushActivityStats();

		const entries = await ActivityModel.find({ guildId: guild.id, day: { $gte: new Date(days[0]) } }).lean();

		const byDay = new Map(days.map(day => [day, { day, message: 0, join: 0, leave: 0, voice: 0 }]));
		const total: Record<ActivityKind, number> = { message: 0, join: 0, leave: 0, voice: 0 };
		const channels = new Map<string, number>();

		for (const { day, kind, channelId, count } of entries) {
			const point = byDay.get(day.getTime());
			if (point) point[kind] += count;

			total[kind] += count;
			if (channelId) channels.set(channelId, (channels.get(channelId) ?? 0) + count);
		}

		return send(reply, {
			days: days.length,
			members: guild.memberCount,
			messages: total.message,
			joins: total.join,
			leaves: total.leave,
			voiceMinutes: total.voice,
			daily: [...byDay.values()].map(({ day, message, join, leave, voice }) => ({
				day,
				messages: message,
				joins: join,
				leaves: leave,
				voiceMinutes: voice,
			})),
			channels: [...channels]
				.map(([id, count]) => ({ id, name: guild.channels.cache.get(id)?.name ?? null, count }))
				.sort((a, b) => b.count - a.count)
				.slice(0, TOP_CHANNELS),
		});
	});
}
