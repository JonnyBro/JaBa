import { Guild } from "discord.js";

const MEMBERS_REFETCH_MS = 5 * 60_000;

const lastFetches = new Map<string, { at: number; done: Promise<void> }>();

/** A full member list is a gateway request, so it is only refreshed every few minutes */
export const ensureMembers = async (guild: Guild) => {
	const last = lastFetches.get(guild.id);
	if (last && Date.now() - last.at < MEMBERS_REFETCH_MS) return last.done;

	const done = guild.members.fetch().then(() => {});
	lastFetches.set(guild.id, { at: Date.now(), done });

	try {
		await done;
	} catch (error) {
		lastFetches.delete(guild.id);
		throw error;
	}
};
