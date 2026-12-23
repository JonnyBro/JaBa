import logger from "@/helpers/logger.js";
import EconomyFlowModel, { CreditSource } from "@/models/EconomyFlowModel.js";

const FLUSH_INTERVAL = 60_000;
export const DAY = 24 * 60 * 60 * 1000;

const pending = new Map<string, { guildId: string; day: Date; source: CreditSource; earned: number; spent: number }>();

export const today = () => Math.floor(Date.now() / DAY) * DAY;

/** A positive amount appeared on the server, a negative one left it */
export const recordCredits = (guildId: string, source: CreditSource, amount: number) => {
	if (!amount) return;

	const day = today();
	const key = `${guildId}:${day}:${source}`;
	const entry = pending.get(key) ?? { guildId, day: new Date(day), source, earned: 0, spent: 0 };

	if (amount > 0) entry.earned += amount;
	else entry.spent -= amount;

	pending.set(key, entry);
};

export const flushEconomyStats = async () => {
	if (!pending.size) return;

	const entries = [...pending.values()];
	pending.clear();

	await EconomyFlowModel.bulkWrite(
		entries.map(({ guildId, day, source, earned, spent }) => ({
			updateOne: { filter: { guildId, day, source }, update: { $inc: { earned, spent } }, upsert: true },
		})),
	).catch(error => logger.warn("[Stats] Failed to save economy stats:", error));
};

export const startEconomyStats = () => setInterval(() => void flushEconomyStats(), FLUSH_INTERVAL).unref();
