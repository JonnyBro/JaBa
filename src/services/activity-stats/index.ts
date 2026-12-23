import logger from "@/helpers/logger.js";
import { today } from "@/helpers/stats-days.js";
import ActivityModel, { ActivityKind, IActivitySchema } from "@/models/ActivityModel.js";

const FLUSH_INTERVAL = 60_000;

const pending = new Map<string, IActivitySchema>();

export const recordActivity = (guildId: string, kind: ActivityKind, channelId: string | null = null, amount = 1) => {
	const day = today();
	const key = `${guildId}:${day}:${kind}:${channelId}`;
	const entry = pending.get(key) ?? { guildId, day: new Date(day), kind, channelId, count: 0 };

	entry.count += amount;
	pending.set(key, entry);
};

export const flushActivityStats = async () => {
	if (!pending.size) return;

	const entries = [...pending.values()];
	pending.clear();

	await ActivityModel.bulkWrite(
		entries.map(({ count, ...filter }) => ({
			updateOne: { filter, update: { $inc: { count } }, upsert: true },
		})),
	).catch(error => logger.warn("[Stats] Failed to save activity stats:", error));
};

export const startActivityStats = () => setInterval(() => void flushActivityStats(), FLUSH_INTERVAL).unref();
