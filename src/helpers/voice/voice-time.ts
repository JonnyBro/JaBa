import { addXp, applyMultipliers, handleLevelUp } from "@/helpers/community/levels.js";
import logger from "@/helpers/logger.js";
import GuildModel, { IGuildSchema, XpSettings } from "@/models/GuildModel.js";
import MemberModel from "@/models/MemberModel.js";
import { recordActivity } from "@/services/activity-stats/index.js";
import useClient from "@/utils/use-client.js";
import { Collection, Guild, GuildMember, VoiceState } from "discord.js";

const MIN_PEOPLE = 2;

/** Someone whose connection dropped can come back within this time and keep their minutes */
const GRACE = 10 * 60_000;

/** Minutes that already count towards the next experience */
const xpMinutes = new Map<string, { count: number; seenAt: number }>();

/** Bots, the AFK channel and members who can't hear anyone don't count */
const isPresent = ({ member, guild, channelId, deaf }: VoiceState) =>
	!!member && !member.user.bot && !!channelId && channelId !== guild.afkChannelId && !deaf;

const givesXp = ({ channelId, mute, suppress }: VoiceState, xp: XpSettings) =>
	!xp.ignoredChannels.includes(channelId!) && (xp.voice.muted || (!mute && !suppress));

const withCompany = (states: VoiceState[]) => {
	const people = new Map<string, number>();
	for (const { channelId } of states) people.set(channelId!, (people.get(channelId!) ?? 0) + 1);

	return states.filter(({ channelId }) => people.get(channelId!)! >= MIN_PEOPLE);
};

const saveMinutes = async (guilds: Collection<string, Guild>) => {
	const members = [...guilds.values()].flatMap(guild => {
		const states = withCompany(guild.voiceStates.cache.filter(isPresent).map(state => state));
		if (states.length) recordActivity(guild.id, "voice", null, states.length);

		return states.map(({ id, streaming, selfVideo }) => ({
			filter: { id, guildID: guild.id },
			minutes: {
				voiceMinutes: 1,
				...(streaming && { streamMinutes: 1 }),
				...(selfVideo && { cameraMinutes: 1 }),
			},
		}));
	});
	if (!members.length) return;

	await MemberModel.bulkWrite(
		members.map(({ filter, minutes }) => ({
			updateOne: { filter, update: { $inc: minutes }, upsert: true },
		})),
		{ ordered: false },
	).catch(error => logger.warn("[Stats] Failed to save the time in voice channels:", error));
};

const giveVoiceXp = async (member: GuildMember, xp: XpSettings) => {
	const won = applyMultipliers(member, xp.voice.amount, xp);
	if (!won) return;

	const { ref, reached } = await addXp(member.guild.id, member.id, won);
	for (const level of reached) await handleLevelUp(member, ref, level);
};

const countXp = async (guild: Guild, xp: XpSettings) => {
	const states = guild.voiceStates.cache.filter(state => state.channelId).map(state => state);
	const counted = new Set(withCompany(states.filter(state => isPresent(state) && givesXp(state, xp))));

	for (const state of states) {
		const key = `${guild.id}:${state.id}`;
		const count = (xpMinutes.get(key)?.count ?? 0) + (counted.has(state) ? 1 : 0);
		const isEarned = counted.has(state) && count >= xp.voice.minutes;

		xpMinutes.set(key, { count: isEarned ? 0 : count, seenAt: Date.now() });
		if (!isEarned) continue;

		await giveVoiceXp(state.member!, xp).catch(error =>
			logger.error(`[Levels] Failed to give voice XP to ${state.id} in ${guild.id}:`, error),
		);
	}
};

/** Runs once a minute */
export const countVoiceMinutes = async () => {
	const active = useClient().guilds.cache.filter(guild => guild.voiceStates.cache.size > 0);

	if (active.size) {
		await saveMinutes(active);

		const guilds = await GuildModel.find({
			id: { $in: [...active.keys()] },
			"plugins.levels.xp.enabled": true,
			"plugins.levels.xp.voice.enabled": true,
		}).lean<IGuildSchema[]>();

		for (const { id, plugins } of guilds) await countXp(active.get(id)!, plugins.levels.xp);
	}

	for (const [key, { seenAt }] of xpMinutes) if (seenAt < Date.now() - GRACE) xpMinutes.delete(key);
};
