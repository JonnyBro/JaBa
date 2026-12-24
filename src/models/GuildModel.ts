import type { Block } from "@/helpers/messages/message-blocks.js";
import { forgetGuildSettings } from "@/services/guild-settings/index.js";
import useClient from "@/utils/use-client.js";
import { model, Schema } from "mongoose";

const client = useClient();

export const LEVEL_UP_MODES = ["reply", "channel", "off"] as const;
export type LevelUpMode = (typeof LEVEL_UP_MODES)[number];

export interface LevelReward {
	level: number;
	roleId: string | null;
	credits: number;
}

export interface XpMultiplier {
	roleId: string;
	/** Percent of the usual experience, 0 turns it off for the role */
	percent: number;
}

export interface VoiceXpSettings {
	enabled: boolean;
	/** Experience for every `minutes` in a voice channel */
	amount: number;
	minutes: number;
	/** Count members with their microphone off too */
	muted: boolean;
}

export interface XpSettings {
	enabled: boolean;
	/** Experience for one message */
	min: number;
	max: number;
	/** Seconds between messages that count */
	cooldown: number;
	/** Text and voice channels, threads inside them are skipped too */
	ignoredChannels: string[];
	multipliers: XpMultiplier[];
	voice: VoiceXpSettings;
}

export interface LevelSettings {
	/** "reply" answers the message that got the level, "channel" posts to `channel` */
	mode: LevelUpMode;
	channel: string | null;
	/** Keep the roles of lower rewards, otherwise only the highest one stays */
	stack: boolean;
	rewards: LevelReward[];
	xp: XpSettings;
}

export interface GreetingMessage {
	enabled: boolean;
	/** Unused for the DM greeting */
	channel: string | null;
	blocks: Block[];
	color: string | null;
	/** Shows the member's avatar next to the first text block */
	avatar: boolean;
}

export interface GreetingSettings {
	welcome: GreetingMessage;
	goodbye: GreetingMessage;
	dm: GreetingMessage;
	autoroles: string[];
}

export const WARN_ACTIONS = ["timeout", "kick", "ban"] as const;
export type WarnAction = (typeof WARN_ACTIONS)[number];

export interface WarnRule {
	/** Fires when the member reaches exactly this many active warns */
	count: number;
	action: WarnAction;
	/** Timeout length, only for "timeout" */
	minutes: number | null;
}

export interface WarnSettings {
	/** Warns older than this stop counting, 0 keeps them forever */
	expireDays: number;
	dm: boolean;
	rules: WarnRule[];
	/** Discord AutoMod rules that also give a warn */
	automodRules: string[];
}

export const MODLOG_EVENTS = [
	"messageDelete",
	"messageEdit",
	"memberJoin",
	"memberLeave",
	"ban",
	"unban",
	"kick",
	"timeout",
	"nickname",
	"roles",
	"warns",
	"honeypot",
	"automod",
] as const;
export type ModLogEvent = (typeof MODLOG_EVENTS)[number];

export interface ModLogSettings {
	channel: string | null;
	events: Record<ModLogEvent, boolean>;
	/** Message logs skip these channels and threads inside them */
	ignoredChannels: string[];
}

export interface TicketSettings {
	/** Pinged when a ticket opens and count as ticket staff */
	supportRoles: string[];
	/** Gets open/close notes and transcripts */
	logChannel: string | null;
	transcriptDm: boolean;
}

export interface MusicSettings {
	/** When set, only DJs, server managers and a lone listener can control the player */
	djRole: string | null;
	/** 24/7: stay in the voice channel after the queue ends or everyone leaves */
	stay: boolean;
	/** Show the current track in the status of the voice channel */
	status: boolean;
}

export const HONEYPOT_ACTIONS = ["softban", "ban", "timeout"] as const;
export type HoneypotAction = (typeof HONEYPOT_ACTIONS)[number];

export interface HoneypotChannel {
	id: string;
	/** The bot's warning in the channel, null while it's hidden */
	messageId: string | null;
}

export interface HoneypotSettings {
	channels: HoneypotChannel[];
	action: HoneypotAction;
	/** How far back the member's messages get deleted */
	deleteHours: number;
	timeoutMinutes: number;
	dm: boolean;
	warning: boolean;
	/** Null uses the default text in the server's language */
	warningText: string | null;
}

export interface TempVoiceSettings {
	/** Joining one of these voice channels makes a new one for the member */
	channels: string[];
	/** Template with {user}, null uses the default one in the server's language */
	name: string | null;
	/** 0 is no limit */
	limit: number;
}

export const STARBOARD_DEFAULT_EMOJI = "⭐";

export interface StarboardSettings {
	/** Null turns the starboard off */
	channel: string | null;
	/** A regular emoji or a server one like <:name:id> */
	emoji: string;
	/** Reactions needed to get on the board */
	count: number;
	/** Count the reaction of the message's author */
	selfStar: boolean;
	/** Threads inside them are skipped too */
	ignoredChannels: string[];
}

export interface SuggestionSettings {
	/** Null turns suggestions off */
	channel: string | null;
	/** Start a thread for discussion under every suggestion */
	threads: boolean;
	/** Tell the author about a new status */
	dm: boolean;
	/** Minutes between suggestions of one member, 0 is no limit */
	cooldown: number;
}

type BetSettings = { enabled: boolean; minBet: number; maxBet: number };

export interface EconomySettings {
	/** Cooldowns are in minutes, pay is a percent of the usual one */
	work: { enabled: boolean; cooldown: number; pay: number };
	daily: { enabled: boolean; reward: number; streakBonus: number };
	/** Chance and fine are percents */
	rob: { enabled: boolean; cooldown: number; chance: number; fine: number };
	slots: BetSettings;
	coinflip: BetSettings;
	/** The fee is a share of the pot in percent that nobody gets */
	lottery: { enabled: boolean; ticketPrice: number; maxTickets: number; days: number; fee: number };
	/** Roles with their own name and color, limit is how many of them a server can have at once */
	role: { enabled: boolean; price: number; days: number; limit: number };
}

export const ECONOMY_DEFAULTS: EconomySettings = {
	work: { enabled: true, cooldown: 60, pay: 100 },
	daily: { enabled: true, reward: 500, streakBonus: 100 },
	rob: { enabled: true, cooldown: 120, chance: 40, fine: 15 },
	slots: { enabled: true, minBet: 10, maxBet: 100_000 },
	coinflip: { enabled: true, minBet: 10, maxBet: 100_000 },
	lottery: { enabled: true, ticketPrice: 250, maxTickets: 20, days: 7, fee: 10 },
	role: { enabled: false, price: 10_000, days: 30, limit: 50 },
};

/** Slash command options are the same on all servers, so a server can only narrow this range */
export const BET_LIMITS: [min: number, max: number] = [10, 100_000];
const COOLDOWN_LIMITS: [min: number, max: number] = [1, 7 * 24 * 60];

export const ECONOMY_LIMITS: Record<keyof EconomySettings, Record<string, [min: number, max: number]>> = {
	work: { cooldown: COOLDOWN_LIMITS, pay: [10, 1000] },
	daily: { reward: [1, 1_000_000], streakBonus: [0, 1_000_000] },
	rob: { cooldown: COOLDOWN_LIMITS, chance: [1, 100], fine: [1, 100] },
	slots: { minBet: BET_LIMITS, maxBet: BET_LIMITS },
	coinflip: { minBet: BET_LIMITS, maxBet: BET_LIMITS },
	lottery: { ticketPrice: [1, 1_000_000], maxTickets: [1, 1000], days: [1, 30], fee: [0, 50] },
	role: { price: [1, 10_000_000], days: [1, 365], limit: [1, 100] },
};

export interface GuildPlugins {
	birthdays: string | null;
	levels: LevelSettings;
	greetings: GreetingSettings;
	warns: WarnSettings;
	modlog: ModLogSettings;
	tickets: TicketSettings;
	music: MusicSettings;
	honeypot: HoneypotSettings;
	economy: EconomySettings;
	tempVoice: TempVoiceSettings;
	starboard: StarboardSettings;
	suggestions: SuggestionSettings;
}

export interface IGuildSchema {
	id: string;
	language: string;
	plugins: GuildPlugins;
}

const levelRewardSchema = new Schema<LevelReward>(
	{
		level: { type: Number, required: true, min: 1 },
		roleId: { type: String, default: null },
		credits: { type: Number, default: 0, min: 0 },
	},
	{ _id: false },
);

const xpMultiplierSchema = new Schema<XpMultiplier>(
	{
		roleId: { type: String, required: true },
		percent: { type: Number, required: true, min: 0 },
	},
	{ _id: false },
);

const voiceXpSchema = new Schema<VoiceXpSettings>(
	{
		enabled: { type: Boolean, default: false },
		amount: { type: Number, default: 5, min: 1 },
		minutes: { type: Number, default: 5, min: 1 },
		muted: { type: Boolean, default: false },
	},
	{ _id: false },
);

const xpSchema = new Schema<XpSettings>(
	{
		enabled: { type: Boolean, default: true },
		min: { type: Number, default: 1, min: 1 },
		max: { type: Number, default: 3, min: 1 },
		cooldown: { type: Number, default: 15, min: 0 },
		ignoredChannels: { type: [String], default: [] },
		multipliers: { type: [xpMultiplierSchema], default: [] },
		voice: { type: voiceXpSchema, default: () => ({}) },
	},
	{ _id: false },
);

const levelsSchema = new Schema<LevelSettings>(
	{
		mode: { type: String, enum: LEVEL_UP_MODES, default: "reply" },
		channel: { type: String, default: null },
		stack: { type: Boolean, default: true },
		rewards: { type: [levelRewardSchema], default: [] },
		xp: { type: xpSchema, default: () => ({}) },
	},
	{ _id: false },
);

const greetingMessageSchema = new Schema<GreetingMessage>(
	{
		enabled: { type: Boolean, default: false },
		channel: { type: String, default: null },
		blocks: { type: Schema.Types.Mixed, default: () => [] },
		color: { type: String, default: null },
		avatar: { type: Boolean, default: true },
	},
	{ _id: false, minimize: false },
);

const greetingsSchema = new Schema<GreetingSettings>(
	{
		welcome: { type: greetingMessageSchema, default: () => ({}) },
		goodbye: { type: greetingMessageSchema, default: () => ({}) },
		dm: { type: greetingMessageSchema, default: () => ({}) },
		autoroles: { type: [String], default: [] },
	},
	{ _id: false },
);

const warnRuleSchema = new Schema<WarnRule>(
	{
		count: { type: Number, required: true, min: 1 },
		action: { type: String, enum: WARN_ACTIONS, required: true },
		minutes: { type: Number, default: null },
	},
	{ _id: false },
);

const warnsSchema = new Schema<WarnSettings>(
	{
		expireDays: { type: Number, default: 0, min: 0 },
		dm: { type: Boolean, default: true },
		rules: { type: [warnRuleSchema], default: [] },
		automodRules: { type: [String], default: [] },
	},
	{ _id: false },
);

const modlogSchema = new Schema<ModLogSettings>(
	{
		channel: { type: String, default: null },
		events: {
			type: new Schema(
				Object.fromEntries(MODLOG_EVENTS.map(event => [event, { type: Boolean, default: true }])),
				{ _id: false },
			),
			default: () => ({}),
		},
		ignoredChannels: { type: [String], default: [] },
	},
	{ _id: false },
);

const ticketsSchema = new Schema<TicketSettings>(
	{
		supportRoles: { type: [String], default: [] },
		logChannel: { type: String, default: null },
		transcriptDm: { type: Boolean, default: false },
	},
	{ _id: false },
);

const musicSchema = new Schema<MusicSettings>(
	{
		djRole: { type: String, default: null },
		stay: { type: Boolean, default: false },
		status: { type: Boolean, default: true },
	},
	{ _id: false },
);

const honeypotChannelSchema = new Schema<HoneypotChannel>(
	{
		id: { type: String, required: true },
		messageId: { type: String, default: null },
	},
	{ _id: false },
);

const honeypotSchema = new Schema<HoneypotSettings>(
	{
		channels: { type: [honeypotChannelSchema], default: [] },
		action: { type: String, enum: HONEYPOT_ACTIONS, default: "softban" },
		deleteHours: { type: Number, default: 1, min: 0, max: 168 },
		timeoutMinutes: { type: Number, default: 1440, min: 1, max: 40320 },
		dm: { type: Boolean, default: true },
		warning: { type: Boolean, default: true },
		warningText: { type: String, default: null },
	},
	{ _id: false },
);

const tempVoiceSchema = new Schema<TempVoiceSettings>(
	{
		channels: { type: [String], default: [] },
		name: { type: String, default: null },
		limit: { type: Number, default: 0, min: 0, max: 99 },
	},
	{ _id: false },
);

const starboardSchema = new Schema<StarboardSettings>(
	{
		channel: { type: String, default: null },
		emoji: { type: String, default: STARBOARD_DEFAULT_EMOJI },
		count: { type: Number, default: 3, min: 1 },
		selfStar: { type: Boolean, default: false },
		ignoredChannels: { type: [String], default: [] },
	},
	{ _id: false },
);

const suggestionsSchema = new Schema<SuggestionSettings>(
	{
		channel: { type: String, default: null },
		threads: { type: Boolean, default: false },
		dm: { type: Boolean, default: true },
		cooldown: { type: Number, default: 10, min: 0 },
	},
	{ _id: false },
);

const economySchema = new Schema<EconomySettings>(
	Object.fromEntries(
		Object.entries(ECONOMY_DEFAULTS).map(([name, defaults]) => {
			const fields = Object.entries(defaults).map(([key, value]) => [
				key,
				{ type: typeof value === "boolean" ? Boolean : Number, default: value },
			]);

			return [name, { type: new Schema(Object.fromEntries(fields), { _id: false }), default: () => ({}) }];
		}),
	),
	{ _id: false },
);

const pluginsSchema = new Schema(
	{
		birthdays: { type: String, default: null },
		levels: { type: levelsSchema, default: () => ({}) },
		greetings: { type: greetingsSchema, default: () => ({}) },
		warns: { type: warnsSchema, default: () => ({}) },
		modlog: { type: modlogSchema, default: () => ({}) },
		tickets: { type: ticketsSchema, default: () => ({}) },
		music: { type: musicSchema, default: () => ({}) },
		honeypot: { type: honeypotSchema, default: () => ({}) },
		economy: { type: economySchema, default: () => ({}) },
		tempVoice: { type: tempVoiceSchema, default: () => ({}) },
		starboard: { type: starboardSchema, default: () => ({}) },
		suggestions: { type: suggestionsSchema, default: () => ({}) },
	},
	{ _id: false },
);

const guildSchema = new Schema<IGuildSchema>({
	id: { type: String, required: true },
	language: {
		type: String,
		default: () => client.configService.get<string>("DEFAULT_LANG"),
	},
	plugins: { type: pluginsSchema, default: () => ({}) },
});

guildSchema.post("save", guildData => {
	forgetGuildSettings(guildData.id);
});

export default model<IGuildSchema>("Guild", guildSchema);
