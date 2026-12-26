import { isSyncingLevelRoles, syncLevelRoles } from "@/helpers/community/levels.js";
import logger from "@/helpers/logger.js";
import { isSelfRole } from "@/helpers/messages/role-buttons.js";
import MemberModel from "@/models/MemberModel.js";
import {
	LEVEL_UP_MODES,
	LevelReward,
	LevelSettings,
	LevelUpMode,
	XpMultiplier,
	XpSettings,
} from "@/models/GuildModel.js";
import useClient from "@/utils/use-client.js";
import { Guild } from "discord.js";
import { FastifyInstance } from "fastify";
import { logAction } from "../../audit.js";
import { getSendableChannel } from "../../channels.js";
import { ensureMembers } from "@/helpers/members-cache.js";
import { getSelfRoles } from "../../roles.js";
import { fail, send } from "../../utils.js";

const MAX_REWARDS = 50;
const MAX_LEVEL = 1000;
const MAX_CREDITS = 1e9;
const MAX_XP = 100;
const MAX_XP_COOLDOWN = 3600;
const MAX_IGNORED = 50;
const MAX_MULTIPLIERS = 25;
const MAX_PERCENT = 1000;
const MAX_VOICE_MINUTES = 60;

const serialize = (levels: LevelSettings) => ({
	mode: levels.mode,
	channel: levels.channel,
	stack: levels.stack,
	rewards: [...levels.rewards]
		.sort((a, b) => a.level - b.level)
		.map(r => ({ level: r.level, roleId: r.roleId, credits: r.credits })),
	xp: {
		enabled: levels.xp.enabled,
		min: levels.xp.min,
		max: levels.xp.max,
		cooldown: levels.xp.cooldown,
		ignoredChannels: [...levels.xp.ignoredChannels],
		multipliers: levels.xp.multipliers.map(m => ({ roleId: m.roleId, percent: m.percent })),
		voice: {
			enabled: levels.xp.voice.enabled,
			amount: levels.xp.voice.amount,
			minutes: levels.xp.voice.minutes,
			muted: levels.xp.voice.muted,
		},
	},
});

const isInt = (value: unknown, min: number, max: number): value is number =>
	typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

/** Bots have their own roles that nobody else can get. The booster role is managed too, but it's a useful one */
const getXpRoles = (guild: Guild) =>
	guild.roles.cache
		.filter(role => role.id !== guild.id && !role.tags?.botId)
		.sort((a, b) => b.position - a.position)
		.map(role => ({ id: role.id, name: role.name, color: role.hexColor }));

const parseXp = (guild: Guild, raw: unknown): XpSettings | string => {
	const body = (raw ?? {}) as Record<string, unknown>;

	if (!isInt(body.min, 1, MAX_XP) || !isInt(body.max, 1, MAX_XP))
		return `Experience for a message must be from 1 to ${MAX_XP}`;
	if (body.min > body.max) return "The lowest experience is above the highest one";
	if (!isInt(body.cooldown, 0, MAX_XP_COOLDOWN))
		return `The experience cooldown must be from 0 to ${MAX_XP_COOLDOWN} seconds`;

	const voice = (body.voice ?? {}) as Record<string, unknown>;
	if (!isInt(voice.amount, 1, MAX_XP)) return `Experience for voice channels must be from 1 to ${MAX_XP}`;
	if (!isInt(voice.minutes, 1, MAX_VOICE_MINUTES))
		return `Experience for voice channels can be given every 1-${MAX_VOICE_MINUTES} minutes`;

	// Channels and roles deleted in Discord just drop out
	const channels = Array.isArray(body.ignoredChannels) ? body.ignoredChannels : [];
	const ignoredChannels = [
		...new Set(channels.filter((id): id is string => typeof id === "string" && guild.channels.cache.has(id))),
	];
	if (ignoredChannels.length > MAX_IGNORED) return `There can be up to ${MAX_IGNORED} channels without experience`;

	const multipliers: XpMultiplier[] = [];
	for (const entry of Array.isArray(body.multipliers) ? (body.multipliers as Record<string, unknown>[]) : []) {
		if (typeof entry?.roleId !== "string" || !guild.roles.cache.has(entry.roleId)) continue;
		if (multipliers.some(m => m.roleId === entry.roleId)) continue;
		if (!isInt(entry.percent, 0, MAX_PERCENT)) return `Role multipliers must be from 0 to ${MAX_PERCENT}%`;

		multipliers.push({ roleId: entry.roleId, percent: entry.percent });
	}
	if (multipliers.length > MAX_MULTIPLIERS) return `There can be up to ${MAX_MULTIPLIERS} role multipliers`;

	return {
		enabled: body.enabled === true,
		min: body.min,
		max: body.max,
		cooldown: body.cooldown,
		ignoredChannels,
		multipliers,
		voice: {
			enabled: voice.enabled === true,
			amount: voice.amount,
			minutes: voice.minutes,
			muted: voice.muted === true,
		},
	};
};

export default async function levelsRoutes(fastify: FastifyInstance) {
	fastify.get("/levels", async (req, reply) => {
		const guildData = await useClient().getGuildSettings(req.guild.id);

		return send(reply, {
			...serialize(guildData.plugins.levels),
			roles: getSelfRoles(req.guild),
			xpRoles: getXpRoles(req.guild),
		});
	});

	fastify.put("/levels", async (req, reply) => {
		const guild = req.guild;
		const body = (req.body ?? {}) as Record<string, unknown>;

		const mode = LEVEL_UP_MODES.find(m => m === body.mode) as LevelUpMode | undefined;
		if (!mode) return fail(reply, 400, "Unknown level up mode");

		const channel = mode === "channel" ? getSendableChannel(guild, body.channel) : null;
		if (mode === "channel" && !channel) return fail(reply, 400, "Pick a channel the bot can send messages to");

		const input = Array.isArray(body.rewards) ? (body.rewards as Record<string, unknown>[]) : [];
		if (input.length > MAX_REWARDS) return fail(reply, 400, `There can be up to ${MAX_REWARDS} rewards`);

		const rewards: LevelReward[] = [];
		for (const raw of input) {
			if (!isInt(raw?.level, 1, MAX_LEVEL)) return fail(reply, 400, `Levels must be from 1 to ${MAX_LEVEL}`);
			if (rewards.some(r => r.level === raw.level))
				return fail(reply, 400, `Level ${raw.level} has more than one reward`);

			const credits = raw.credits ?? 0;
			if (!isInt(credits, 0, MAX_CREDITS)) return fail(reply, 400, `Credits must be from 0 to ${MAX_CREDITS}`);

			let roleId: string | null = null;
			if (raw.roleId !== null && raw.roleId !== undefined) {
				const role = typeof raw.roleId === "string" ? guild.roles.cache.get(raw.roleId) : null;
				if (!role || !isSelfRole(role))
					return fail(reply, 400, `The bot can't give the role of level ${raw.level}`);

				roleId = role.id;
			}

			if (!roleId && !credits) return fail(reply, 400, `Level ${raw.level} needs a role or credits`);

			rewards.push({ level: raw.level, roleId, credits });
		}

		const xp = parseXp(guild, body.xp);
		if (typeof xp === "string") return fail(reply, 400, xp);

		const guildData = await useClient().getGuildData(guild.id);
		const before = serialize(guildData.plugins.levels);

		guildData.set("plugins.levels", {
			mode,
			channel: channel?.id ?? null,
			stack: body.stack !== false,
			rewards,
			xp,
		});
		await guildData.save();

		const after = serialize(guildData.plugins.levels);
		const summary = (s: ReturnType<typeof serialize>) => ({
			...s,
			rewards: s.rewards.length,
			xp: { ...s.xp, multipliers: s.xp.multipliers.map(m => `${m.roleId}: ${m.percent}%`) },
		});

		await logAction(req, guild.id, {
			action: "levels.update",
			details: {
				before: summary(before),
				after: summary(after),
			},
		});

		return send(reply, after);
	});

	fastify.post("/levels/sync", async (req, reply) => {
		const guild = req.guild;
		if (isSyncingLevelRoles(guild.id)) return fail(reply, 409, "Rewards are already being given out");

		const { levels } = (await useClient().getGuildSettings(guild.id)).plugins;
		const lowest = Math.min(...levels.rewards.filter(r => r.roleId).map(r => r.level));
		if (!Number.isFinite(lowest)) return fail(reply, 400, "There are no reward roles");

		await ensureMembers(guild);

		const members = (
			await MemberModel.find({ guildID: guild.id, level: { $gte: lowest } }, { id: 1, level: 1 }).lean()
		).filter(m => guild.members.cache.has(m.id));

		// Role changes are rate limited, on a big server this takes minutes, so the request doesn't wait for it
		void syncLevelRoles(guild, members).catch(error =>
			logger.error(`[Levels] Failed to sync reward roles in ${guild.id}:`, error),
		);

		await logAction(req, guild.id, { action: "levels.sync", details: { members: members.length } });

		return send(reply, { members: members.length }, 202);
	});
}
