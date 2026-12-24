import { formatCredits, giveCredits, updateMember } from "@/helpers/economy/economy.js";
import { getXpForNextLevel, randomNum, translateContext } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import { XpSettings } from "@/models/GuildModel.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import useClient from "@/utils/use-client.js";
import { Guild, GuildMember, Message } from "discord.js";
import { Types } from "mongoose";

/** How much experience the message gives, 0 when its channel or author doesn't get any */
export const rollXp = (message: Message<true>, xp: XpSettings) => {
	const { channel, member } = message;
	const channelId = channel.isThread() ? channel.parentId : channel.id;
	if (!xp.enabled || (channelId && xp.ignoredChannels.includes(channelId))) return 0;

	return applyMultipliers(member, randomNum(xp.min, xp.max), xp);
};

/** 0 when one of the member's roles turns the experience off */
export const applyMultipliers = (member: GuildMember | null, base: number, xp: XpSettings) => {
	const percents = xp.multipliers.filter(m => member?.roles.cache.has(m.roleId)).map(m => m.percent);
	if (percents.includes(0)) return 0;

	const percent = percents.length ? Math.max(...percents) : 100;
	const amount = (base * percent) / 100;

	// The fraction becomes a chance of one more point, otherwise +10% to 1-3 experience would round to nothing
	return Math.floor(amount) + (Math.random() < amount % 1 ? 1 : 0);
};

type MemberRef = { _id: Types.ObjectId };

/** Returns the levels the member has just reached */
export const addXp = async (guildId: string, memberId: string, won: number) => {
	const memberData = await useClient().getMemberData(guildId, memberId);
	const ref: MemberRef = { _id: memberData._id };
	const reached: number[] = [];

	let { level } = memberData;
	let exp = memberData.exp + won;
	while (exp >= getXpForNextLevel(level)) {
		exp -= getXpForNextLevel(level++);
		reached.push(level);
	}

	if (!reached.length) {
		await updateMember(ref, { $inc: { exp: won } });
		return { ref, reached };
	}

	const result = await updateMember(
		{ ...ref, level: memberData.level, exp: memberData.exp },
		{ $set: { level, exp } },
	);

	return { ref, reached: result.modifiedCount ? reached : [] };
};

/**
 * Hands out the reward of the reached level and congratulates the member where the server wants it.
 * Without a message the level was reached in a voice channel, and its chat is used instead of a reply
 */
export const handleLevelUp = async (
	member: GuildMember,
	memberRef: MemberRef,
	level: number,
	message?: Message<true>,
) => {
	const { guild } = member;
	const { levels } = (await useClient().getGuildSettings(guild.id)).plugins;
	const reward = levels.rewards.find(r => r.level === level);
	const t = (key: string, args?: Record<string, unknown>) => translateContext(guild, key, args);

	const gained: string[] = [];

	if (reward?.credits) {
		await giveCredits(memberRef, reward.credits, await t("misc:LEVEL_REWARD_TRANSACTION", { level }));
		recordCredits(guild.id, "levels", reward.credits);
		gained.push(await formatCredits(guild, reward.credits));
	}

	const role = reward?.roleId ? guild.roles.cache.get(reward.roleId) : null;
	if (role?.editable)
		try {
			await member.roles.add(role, `Reached level ${level}`);
			gained.push(role.toString());

			if (!levels.stack) {
				const lower = levels.rewards
					.map(r => r.roleId)
					.filter((id): id is string => !!id && id !== role.id && member.roles.cache.has(id));

				if (lower.length) await member.roles.remove(lower, `Reached level ${level}`);
			}
		} catch (error) {
			logger.warn(`[Levels] Can't give the level ${level} role in ${guild.id}:`, error);
		}

	if (levels.mode === "off") return;

	const lines = [
		await t(levels.mode === "reply" && message ? "misc:LEVEL_UP" : "misc:LEVEL_UP_USER", {
			level,
			user: member.toString(),
		}),
	];
	if (gained.length) lines.push(`🎁 ${await t("misc:LEVEL_REWARD", { rewards: gained.join(", ") })}`);

	const content = lines.join("\n");

	if (levels.mode === "reply" && message) {
		await message.reply({ content, allowedMentions: { parse: [], repliedUser: false } });
		return;
	}

	const channelId = levels.mode === "reply" ? member.voice.channelId : levels.channel;
	const channel = channelId ? await guild.channels.fetch(channelId).catch(() => null) : null;
	if (!channel?.isSendable()) return;

	await channel.send({ content, allowedMentions: { users: [member.id] } });
};

const syncing = new Set<string>();

export const isSyncingLevelRoles = (guildId: string) => syncing.has(guildId);

/**
 * Gives every member the reward roles of the levels they already have, and with stacking off takes the lower ones.
 * Credits aren't paid here, there's no record of who already got them on level up
 */
export const syncLevelRoles = async (guild: Guild, members: { id: string; level: number }[]) => {
	const { levels } = (await useClient().getGuildSettings(guild.id)).plugins;
	const rewards = levels.rewards
		.filter(r => r.roleId && guild.roles.cache.get(r.roleId)?.editable)
		.sort((a, b) => a.level - b.level);

	syncing.add(guild.id);
	let updated = 0;

	try {
		for (const { id, level } of members) {
			const member = guild.members.cache.get(id);
			if (!member || member.user.bot) continue;

			const earned = rewards.filter(r => r.level <= level).map(r => r.roleId!);
			const keep = levels.stack ? earned : earned.slice(-1);
			const toAdd = keep.filter(roleId => !member.roles.cache.has(roleId));
			const extra = rewards.map(r => r.roleId!).filter(id => !keep.includes(id) && member.roles.cache.has(id));
			const toRemove = levels.stack ? [] : extra;

			if (!toAdd.length && !toRemove.length) continue;

			try {
				if (toAdd.length) await member.roles.add(toAdd, "Level rewards sync");
				if (toRemove.length) await member.roles.remove(toRemove, "Level rewards sync");
				updated++;
			} catch (error) {
				logger.warn(`[Levels] Can't sync the reward roles of ${id} in ${guild.id}:`, error);
			}
		}
	} finally {
		syncing.delete(guild.id);
	}

	logger.info(`[Levels] Synced reward roles in ${guild.id}: ${updated} member(s) updated`);

	return updated;
};
