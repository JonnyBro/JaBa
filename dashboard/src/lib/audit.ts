import type { AuditEntry, GuildDetails } from "@/api/types";
import { i18n } from "@/i18n";
import { formatNumber } from "@/lib/format";

/** Tabs the log can be filtered by, `types` are the first parts of the actions */
export const AUDIT_SECTIONS = [
	{ label: "server.tabs.settings", types: ["settings"] },
	{ label: "server.tabs.members", types: ["member"] },
	{ label: "server.tabs.warns", types: ["warns"] },
	{ label: "server.tabs.modlog", types: ["modlog"] },
	{ label: "server.tabs.honeypot", types: ["honeypot"] },
	{ label: "server.tabs.tickets", types: ["tickets"] },
	{ label: "server.tabs.greetings", types: ["greetings"] },
	{ label: "server.tabs.levels", types: ["levels"] },
	{ label: "server.groups.economy", types: ["economy", "shop", "lottery", "goal"] },
	{ label: "server.tabs.giveaways", types: ["giveaway"] },
	{ label: "server.tabs.polls", types: ["poll"] },
	{ label: "server.tabs.messages", types: ["message"] },
	{ label: "server.tabs.tempVoice", types: ["tempvoice"] },
	{ label: "server.tabs.starboard", types: ["starboard"] },
	{ label: "server.tabs.suggestions", types: ["suggestions", "suggestion"] },
	{ label: "server.tabs.gameservers", types: ["gameservers"] },
	{ label: "server.tabs.emojis", types: ["emoji"] },
];

const LABELS: Record<string, string | string[]> = {
	"settings.language": "server.language",
	"settings.birthdays": "server.birthdays",
	"settings.djRole": "server.djRole",
	"settings.musicStay": "server.musicStay",
	"settings.musicStatus": "server.musicStatus",
	"member.money": "members.money",
	"member.bank": "members.bank",
	"member.exp": "members.exp",
	"member.level": "members.level",
	"member.items": "members.inventory",
	"levels.mode": "levels.mode",
	"levels.channel": "levels.channel",
	"levels.stack": "levels.stack",
	"levels.rewards": "levels.rewardsTitle",
	"levels.xp.enabled": "levels.xp.title",
	"levels.xp.min": "levels.xp.min",
	"levels.xp.max": "levels.xp.max",
	"levels.xp.cooldown": ["levels.xp.title", "levels.xp.cooldown"],
	"levels.xp.ignoredChannels": "levels.xp.channels",
	"levels.xp.multipliers": "levels.xp.roles",
	"levels.xp.voice.enabled": "levels.xp.voice.enabled",
	"levels.xp.voice.amount": ["levels.xp.voice.title", "levels.xp.voice.amount"],
	"levels.xp.voice.minutes": ["levels.xp.voice.title", "levels.xp.voice.minutes"],
	"levels.xp.voice.muted": ["levels.xp.voice.title", "levels.xp.voice.muted"],
	"greetings.welcome": "greetings.kinds.welcome",
	"greetings.goodbye": "greetings.kinds.goodbye",
	"greetings.dm": "greetings.kinds.dm",
	"greetings.autoroles": "greetings.autorolesTitle",
	"warns.expireDays": "warns.expireDays",
	"warns.dm": "warns.dm",
	"warns.rules": "warns.rulesTitle",
	"warns.automodRules": "warns.automodTitle",
	"modlog.channel": "modlog.channel",
	"modlog.ignoredChannels": "modlog.ignoredTitle",
	"honeypot.channels": "honeypot.channels",
	"honeypot.action": "honeypot.punishTitle",
	"honeypot.timeoutMinutes": "honeypot.timeoutMinutes",
	"honeypot.deleteHours": "honeypot.deleteHours",
	"honeypot.dm": "honeypot.dm",
	"honeypot.warning": "honeypot.warning",
	"honeypot.warningText": ["honeypot.warningTitle", "honeypot.warningText"],
	"tickets.supportRoles": "tickets.supportRoles",
	"tickets.logChannel": "tickets.logChannel",
	"tickets.transcriptDm": "tickets.transcriptDm",
	"tempvoice.channels": "tempVoice.channels",
	"tempvoice.name": "tempVoice.name",
	"tempvoice.limit": "tempVoice.limit",
	"starboard.channel": "starboard.channel",
	"starboard.emoji": "starboard.emoji",
	"starboard.count": "starboard.count",
	"starboard.selfStar": "starboard.selfStar",
	"starboard.ignoredChannels": "starboard.ignoredTitle",
	"suggestions.channel": "suggestions.channel",
	"suggestions.cooldown": "suggestions.cooldown",
	"suggestions.threads": "suggestions.threads",
	"suggestions.dm": "suggestions.dm",
	"suggestion.status": "suggestions.statusLabel",
	"suggestion.response": "audit.response",
	"gameservers.game": "gameservers.game",
	"gameservers.host": "gameservers.host",
	"gameservers.port": "gameservers.port",
	"gameservers.channelId": "gameservers.channel",
	"gameservers.title": "gameservers.title",
	"gameservers.description": "gameservers.description",
	"gameservers.interval": "gameservers.interval",
	"gameservers.fields": "gameservers.fieldsTitle",
	"gameservers.connectButton": "audit.connectButton",
	"gameservers.copyButton": "audit.copyButton",
	"gameservers.graph": "audit.graph",
};

const OPTIONS: Record<string, string> = {
	"levels.mode": "levels.modes",
	"honeypot.action": "honeypot.actions",
	"suggestion.status": "suggestions.status",
};

type Details = Record<string, unknown>;

const t = (key: string) => i18n.global.t(key);

const isObject = (value: unknown): value is Details =>
	typeof value === "object" && value !== null && !Array.isArray(value);

// Nested settings like the mod log events become "events.ban" so only the changed ones show up
const flatten = (details: Details, prefix = ""): Details =>
	Object.fromEntries(
		Object.entries(details).flatMap(([key, value]) =>
			isObject(value) ? Object.entries(flatten(value, `${prefix}${key}.`)) : [[`${prefix}${key}`, value]],
		),
	);

const fieldLabel = (type: string, key: string) => {
	const [section, field] = key.split(".");
	if (type === "economy" && field)
		return field === "enabled" ? `/${section}` : `/${section} | ${t(`economySettings.fields.${field}`)}`;
	if (type === "modlog" && section === "events") return t(`modlog.events.${field}`);

	const label = LABELS[`${type}.${key}`];
	return label ? [label].flat().map(t).join(" | ") : key;
};

const replaceIds = (guild: GuildDetails, text: string) =>
	text.replace(/\d{17,20}/g, id => {
		const channel = [...guild.channels, ...guild.voiceChannels].find(c => c.id === id);
		if (channel) return `#${channel.name}`;

		const role = guild.roles.find(r => r.id === id);
		return role ? `@${role.name}` : id;
	});

const formatValue = (guild: GuildDetails, field: string, value: unknown): string => {
	if (value === null || value === undefined || value === "") return "-";
	if (typeof value === "boolean") return t(value ? "audit.on" : "audit.off");
	if (typeof value === "number") return field === "gameservers.port" ? String(value) : formatNumber(value);
	if (Array.isArray(value)) {
		// Nothing here knows the names of AutoMod rules, and the objects are too big to show
		if (field === "warns.automodRules" || value.some(isObject)) return formatNumber(value.length);
		return value.map(item => formatValue(guild, field, item)).join(", ") || "-";
	}

	const text = value as string;
	if (OPTIONS[field]) return t(`${OPTIONS[field]}.${text}`);
	if (field === "settings.language") return guild.languages.find(l => l.locale === text)?.nativeName ?? text;

	return replaceIds(guild, text);
};

export const auditChanges = (guild: GuildDetails, entry: AuditEntry) => {
	const { before, after } = entry.details ?? {};
	const [type] = entry.action.split(".");

	if (typeof before === "string" && typeof after === "string") return [{ label: null, from: before, to: after }];
	if (!isObject(before) || !isObject(after)) return [];

	const from = flatten(before);
	const to = flatten(after);

	return Object.keys(to)
		.filter(key => JSON.stringify(from[key]) !== JSON.stringify(to[key]))
		.map(key => ({
			label: fieldLabel(type, key),
			from: formatValue(guild, `${type}.${key}`, from[key]),
			to: formatValue(guild, `${type}.${key}`, to[key]),
		}));
};

/** Channel of a message, those entries have no target */
export const auditChannel = (guild: GuildDetails, entry: AuditEntry) => {
	const id = entry.details?.channelId;
	return typeof id === "string" ? replaceIds(guild, id) : null;
};
