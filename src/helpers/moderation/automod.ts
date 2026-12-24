import { shortenString, translateContext } from "@/helpers/functions.js";
import { COLORS, formatUser, postModLog, quote } from "@/helpers/moderation/modlog.js";
import { addWarn, canWarn, getWarnSettings } from "@/helpers/moderation/warns.js";
import { AutoModerationActionExecution, AutoModerationActionType, Guild } from "discord.js";
import { setTimeout as sleep } from "node:timers/promises";

const GROUP_DELAY = 1500;
/** Someone who keeps retrying a blocked message shouldn't collect a ban in half a minute */
const WARN_COOLDOWN = 60_000;

const ACTION_KEYS: Record<AutoModerationActionType, string> = {
	[AutoModerationActionType.BlockMessage]: "AUTOMOD_BLOCKED",
	[AutoModerationActionType.SendAlertMessage]: "AUTOMOD_ALERTED",
	[AutoModerationActionType.Timeout]: "AUTOMOD_TIMEOUT",
	[AutoModerationActionType.BlockMemberInteraction]: "AUTOMOD_QUARANTINED",
};

const pending = new Map<string, Set<AutoModerationActionType>>();
const lastWarns = new Map<string, number>();

const getRuleName = async (guild: Guild, ruleId: string) =>
	(await guild.autoModerationRules.fetch(ruleId).catch(() => null))?.name ?? ruleId;

const warnMember = async ({ guild, userId, ruleId }: AutoModerationActionExecution, rule: string) => {
	if (!(await getWarnSettings(guild.id)).automodRules.includes(ruleId)) return;

	const key = `${guild.id}:${userId}`;
	const now = Date.now();
	if ((lastWarns.get(key) ?? 0) > now - WARN_COOLDOWN) return;

	const member = await guild.members.fetch(userId).catch(() => null);
	const me = guild.members.me;
	if (!member || !me || !canWarn(me, member)) return;

	for (const [id, time] of lastWarns) if (time <= now - WARN_COOLDOWN) lastWarns.delete(id);
	lastWarns.set(key, now);

	await addWarn(member, me.id, await translateContext(guild, "administration/warn:AUTOMOD_REASON", { rule }));
};

const handleTrigger = async (execution: AutoModerationActionExecution, actions: Set<AutoModerationActionType>) => {
	const { guild, userId, channelId, content, matchedContent } = execution;
	const rule = await getRuleName(guild, execution.ruleId);
	const user = await guild.client.users.fetch(userId).catch(() => null);

	await postModLog(guild, "automod", { color: COLORS.red }, async t => {
		const done = await Promise.all(
			[...actions]
				.map(action => ACTION_KEYS[action])
				.filter(Boolean)
				.map(key => t(key)),
		);

		return [
			`**🛡️ ${await t("AUTOMOD", { user: formatUser(user, userId), rule })}**`,
			channelId && (await t("AUTOMOD_CHANNEL", { channel: `<#${channelId}>` })),
			!!content && quote(content),
			!!matchedContent &&
				(await t("AUTOMOD_MATCHED", { text: shortenString(matchedContent.replaceAll("`", "'"), 200) })),
			!!done.length && (await t("AUTOMOD_ACTIONS", { actions: done.join(", ") })),
			`-# ID: ${userId}`,
		];
	});

	await warnMember(execution, rule);
};

/** Discord sends a separate event for each action of the rule, so they are collected into one trigger first */
export const handleAutoModAction = async (execution: AutoModerationActionExecution) => {
	const key = [execution.guild.id, execution.userId, execution.ruleId, execution.content].join(":");
	const { type } = execution.action;

	const waiting = pending.get(key);
	if (waiting) {
		waiting.add(type);
		return;
	}

	const actions = new Set([type]);
	pending.set(key, actions);
	await sleep(GROUP_DELAY);
	pending.delete(key);

	await handleTrigger(execution, actions);
};
