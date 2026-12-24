import {
	getEconomySettings,
	getGreetings,
	getHoneypot,
	getLevels,
	getModLog,
	getStarboard,
	getSuggestionSettings,
	getTempVoice,
	getTickets,
	getWarns,
	updateEconomySettings,
	updateGreetings,
	updateGuildSettings,
	updateHoneypot,
	updateLevels,
	updateModLog,
	updateStarboard,
	updateSuggestionSettings,
	updateTempVoice,
	updateTicketSettings,
	updateWarnSettings,
} from "@/api";
import type {
	EconomySettings,
	GreetingMessage,
	GreetingSettings,
	GuildDetails,
	GuildSettings,
	HoneypotSettings,
	LevelSettings,
	ModLogSettings,
	StarboardSettings,
	SuggestionSettings,
	TempVoiceSettings,
	TicketSettings,
	WarnSettings,
} from "@/api/types";

const FILE_TYPE = "jaba-settings";
const FILE_VERSION = 1;

type Sections = {
	general: GuildSettings;
	warns: WarnSettings;
	modlog: ModLogSettings;
	honeypot: HoneypotSettings;
	tickets: TicketSettings;
	greetings: GreetingSettings;
	levels: LevelSettings;
	economy: EconomySettings;
	tempVoice: TempVoiceSettings;
	starboard: StarboardSettings;
	suggestions: SuggestionSettings;
};

export type SectionName = keyof Sections;

type Names = Record<string, string>;
type Known = { channels: Names; roles: Names };

type SettingsFile = {
	type: typeof FILE_TYPE;
	version: number;
	guild: { id: string; name: string };
	/** Names of the channels and roles used in the sections, to find the same ones on another server */
	names: Known;
	sections: Partial<Sections>;
};

export type PreparedSection = {
	name: SectionName;
	/** Channels and roles that aren't on this server */
	missing: string[];
	save: () => Promise<unknown>;
};

type Resolver = {
	channel: (id: string | null) => string | null;
	role: (id: string | null) => string | null;
	channels: (ids: string[]) => string[];
	roles: (ids: string[]) => string[];
	/** Only accepts the very same channel */
	exactChannels: (ids: string[]) => string[];
};

const SAVE: { [K in SectionName]: (guildId: string, body: Sections[K]) => Promise<unknown> } = {
	general: updateGuildSettings,
	warns: updateWarnSettings,
	modlog: updateModLog,
	honeypot: updateHoneypot,
	tickets: updateTicketSettings,
	greetings: updateGreetings,
	levels: updateLevels,
	economy: updateEconomySettings,
	tempVoice: updateTempVoice,
	starboard: updateStarboard,
	suggestions: updateSuggestionSettings,
};

const SECTION_NAMES = Object.keys(SAVE) as SectionName[];

const adaptGreeting = (message: GreetingMessage, resolver: Resolver): GreetingMessage => {
	const channel = resolver.channel(message.channel);

	return { ...message, channel, enabled: message.enabled && !!channel };
};

const ADAPT: { [K in SectionName]: (settings: Sections[K], resolver: Resolver) => Sections[K] } = {
	general: (s, r) => ({ ...s, birthdays: r.channel(s.birthdays), djRole: r.role(s.djRole) }),
	warns: s => s,
	modlog: (s, r) => ({ ...s, channel: r.channel(s.channel), ignoredChannels: r.channels(s.ignoredChannels) }),
	// A trap bans everyone who writes in it, so a channel that only has the same name isn't enough
	honeypot: (s, r) => ({ ...s, channels: r.exactChannels(s.channels) }),
	tickets: (s, r) => ({ ...s, supportRoles: r.roles(s.supportRoles), logChannel: r.channel(s.logChannel) }),
	greetings: (s, r) => ({
		welcome: adaptGreeting(s.welcome, r),
		goodbye: adaptGreeting(s.goodbye, r),
		dm: { ...s.dm, channel: null },
		autoroles: r.roles(s.autoroles),
	}),
	levels: (s, r) => {
		const channel = r.channel(s.channel);

		return {
			...s,
			channel,
			mode: s.mode === "channel" && !channel ? "reply" : s.mode,
			rewards: s.rewards
				.map(reward => ({ ...reward, roleId: r.role(reward.roleId) }))
				.filter(reward => reward.roleId || reward.credits),
			xp: {
				...s.xp,
				ignoredChannels: r.channels(s.xp.ignoredChannels),
				multipliers: s.xp.multipliers.flatMap(multiplier => {
					const roleId = r.role(multiplier.roleId);
					return roleId ? [{ ...multiplier, roleId }] : [];
				}),
			},
		};
	},
	economy: s => s,
	tempVoice: (s, r) => ({ ...s, channels: r.channels(s.channels) }),
	starboard: (s, r) => ({ ...s, channel: r.channel(s.channel), ignoredChannels: r.channels(s.ignoredChannels) }),
	suggestions: (s, r) => ({ ...s, channel: r.channel(s.channel) }),
};

const toNames = (items: { id: string; name: string }[]): Names =>
	Object.fromEntries(items.map(({ id, name }) => [id, name]));

const readSettings = async (guild: GuildDetails) => {
	const [warns, modlog, honeypot, tickets, greetings, levels, economy, tempVoice, starboard, suggestions] =
		await Promise.all([
			getWarns(guild.id),
			getModLog(guild.id),
			getHoneypot(guild.id),
			getTickets(guild.id),
			getGreetings(guild.id),
			getLevels(guild.id),
			getEconomySettings(guild.id),
			getTempVoice(guild.id),
			getStarboard(guild.id),
			getSuggestionSettings(guild.id),
		]);

	const sections: Sections = {
		general: guild.settings,
		warns: warns.settings,
		modlog: modlog.settings,
		honeypot: honeypot.settings,
		tickets: tickets.settings,
		greetings: {
			welcome: greetings.welcome,
			goodbye: greetings.goodbye,
			dm: greetings.dm,
			autoroles: greetings.autoroles,
		},
		levels: {
			mode: levels.mode,
			channel: levels.channel,
			stack: levels.stack,
			rewards: levels.rewards,
			xp: levels.xp,
		},
		economy: economy.settings,
		tempVoice: tempVoice.settings,
		starboard: starboard.settings,
		suggestions,
	};
	const known: Known = {
		channels: toNames([...guild.channels, ...guild.voiceChannels]),
		roles: toNames([...guild.roles, ...levels.xpRoles]),
	};

	return { sections, known };
};

export const exportSettings = async (guild: GuildDetails) => {
	const { sections, known } = await readSettings(guild);

	// The file can end up on another server, so it only gets the names it needs
	const text = JSON.stringify(sections);
	const pickUsed = (names: Names) => Object.fromEntries(Object.entries(names).filter(([id]) => text.includes(id)));

	const file: SettingsFile = {
		type: FILE_TYPE,
		version: FILE_VERSION,
		guild: { id: guild.id, name: guild.name },
		names: { channels: pickUsed(known.channels), roles: pickUsed(known.roles) },
		sections,
	};

	return new Blob([JSON.stringify(file, null, "\t")], { type: "application/json" });
};

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Null if this isn't a settings file or it's from a newer version of the dashboard */
export const parseSettingsFile = (text: string): SettingsFile | null => {
	try {
		const file: unknown = JSON.parse(text);
		if (!isObject(file) || file.type !== FILE_TYPE) return null;
		if (typeof file.version !== "number" || file.version > FILE_VERSION) return null;
		if (!isObject(file.guild) || !isObject(file.sections) || !isObject(file.names)) return null;
		if (!isObject(file.names.channels) || !isObject(file.names.roles)) return null;

		return file as SettingsFile;
	} catch {
		return null;
	}
};

/** Settings that aren't in the file, like the ones added after it was made, keep their current values */
const merge = (current: unknown, input: unknown): unknown => {
	if (input === undefined) return current;
	if (Array.isArray(current)) return Array.isArray(input) ? input : current;
	if (!isObject(current)) return input;
	if (!isObject(input)) return current;

	return Object.fromEntries(Object.entries(current).map(([key, value]) => [key, merge(value, input[key])]));
};

const findId = (id: string, from: Names, to: Names) => {
	if (id in to) return id;

	const name = from[id];
	const matches = name ? Object.keys(to).filter(key => to[key] === name) : [];

	return matches.length === 1 ? matches[0] : null;
};

const createResolver = (from: Known, to: Known) => {
	const missing = new Set<string>();

	const resolve = (kind: keyof Known, id: string | null, exact = false) => {
		if (!id) return null;

		const found = findId(id, exact ? {} : from[kind], to[kind]);
		if (!found) missing.add((kind === "channels" ? "#" : "@") + (from[kind][id] ?? id));

		return found;
	};
	const resolveAll = (kind: keyof Known, ids: string[], exact = false) =>
		ids.flatMap(id => resolve(kind, id, exact) ?? []);

	const resolver: Resolver = {
		channel: id => resolve("channels", id),
		role: id => resolve("roles", id),
		channels: ids => resolveAll("channels", ids),
		roles: ids => resolveAll("roles", ids),
		exactChannels: ids => resolveAll("channels", ids, true),
	};

	return { resolver, missing };
};

/** Mentions inside the texts, unknown ones are left as they are */
const moveMentions = <T>(value: T, from: Known, to: Known): T =>
	JSON.parse(
		JSON.stringify(value).replace(/<(#|@&)(\d+)>/g, (mention, prefix: string, id: string) => {
			const kind = prefix === "#" ? "channels" : "roles";
			const found = findId(id, from[kind], to[kind]);

			return found ? `<${prefix}${found}>` : mention;
		}),
	);

const prepareSection = <K extends SectionName>(
	name: K,
	guildId: string,
	file: SettingsFile,
	current: Sections[K],
	known: Known,
): PreparedSection => {
	const { resolver, missing } = createResolver(file.names, known);
	const merged = merge(current, file.sections[name]) as Sections[K];
	const body = ADAPT[name](moveMentions(merged, file.names, known), resolver);

	return { name, missing: [...missing], save: () => SAVE[name](guildId, body) };
};

export const prepareImport = async (guild: GuildDetails, file: SettingsFile) => {
	const { sections, known } = await readSettings(guild);

	return SECTION_NAMES.filter(name => isObject(file.sections[name])).map(name =>
		prepareSection(name, guild.id, file, sections[name], known),
	);
};
