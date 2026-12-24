import type { IGuildSchema } from "@/models/GuildModel.js";
import useClient from "@/utils/use-client.js";

// Saves clear the cache right away, this is only for changes made straight in the database
const TTL = 5 * 60_000;

const cache = new Map<string, { expiresAt: number; settings: Promise<IGuildSchema> }>();

export const forgetGuildSettings = (guildId: string) => cache.delete(guildId);

export const loadGuildSettings = (guildId: string) => {
	const cached = cache.get(guildId);
	if (cached && cached.expiresAt > Date.now()) return cached.settings;

	const settings = useClient()
		.getGuildData(guildId)
		.then(guildData => guildData.toObject({ minimize: false }) as IGuildSchema);

	// The promise itself is cached, so parallel calls share one request
	const entry = { expiresAt: Date.now() + TTL, settings };
	cache.set(guildId, entry);
	settings.catch(() => {
		if (cache.get(guildId) === entry) cache.delete(guildId);
	});

	return settings;
};
