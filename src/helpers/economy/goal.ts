import { formatCredits, giveCredits, takeCredits } from "@/helpers/economy/economy.js";
import { DAY, formatDuration } from "@/helpers/economy/shop.js";
import { createT } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import { isSelfRole } from "@/helpers/messages/role-buttons.js";
import GoalModel, { GoalReward, IGoalSchema } from "@/models/GoalModel.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import { containerMessage, createContainer, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import { escapeMarkdown, Guild, GuildMember, Interaction } from "discord.js";
import { QueryFilter } from "mongoose";

const UNIQUE_ERROR = 11000;
const MAX_ATTEMPTS = 3;
const TOP_SIZE = 3;

export const MAX_GOAL_TITLE = 100;
export const MAX_GOAL_TEXT = 300;
export const GOAL_LIMITS = {
	target: [100, 1_000_000_000],
	share: [1, 100],
	percent: [1, 200],
	rewardDays: [1, 30],
	days: [1, 365],
} as const;

type Goal = IGoalSchema;
export type GoalInput = Pick<Goal, "channelId" | "title" | "target" | "share" | "reward" | "endsAt">;
export type GoalError = "CLOSED" | "LIMIT" | "NOT_ENOUGH" | "BUSY";
export type GoalResult = { ok: true; amount: number; total: number } | { ok: false; error: GoalError };

const fail = (error: GoalError): GoalResult => ({ ok: false, error });

export const getGoal = (guildId: string) => GoalModel.findOne({ guildId, ended: false }).lean();

export const givenBy = ({ entries }: Pick<Goal, "entries">, userId: string) =>
	entries.find(entry => entry.userId === userId)?.amount ?? 0;

export const maxPerMember = ({ target, share }: Pick<Goal, "target" | "share">) =>
	Math.max(1, Math.floor((target * share) / 100));

export const topEntries = ({ entries }: Pick<Goal, "entries">, size: number) =>
	[...entries].sort((a, b) => b.amount - a.amount).slice(0, size);

/** The best bonus that still works, a server can reach a new goal before the old bonus ends */
export const getGoalBonus = (guildId: string) =>
	GoalModel.findOne({ guildId, bonusUntil: { $gt: new Date() } })
		.sort({ "reward.percent": -1 })
		.lean();

/** Extra credits from a reached goal and a line about it for the reply */
export const applyGoalBonus = async (context: Interaction, amount: number) => {
	const goal = await getGoalBonus(context.guildId!);
	if (!goal) return { bonus: 0, line: null };

	const bonus = Math.round((amount * goal.reward.percent) / 100);
	const t = createT(context, "economy/goal");

	return { bonus, line: `🎯 ${await t("BONUS_APPLIED", { bonus })}` };
};

export const describeReward = async (context: Interaction | Guild, { percent, days, roleId, text }: GoalReward) => {
	const t = createT(context, "economy/goal");
	const lines: string[] = [];

	if (percent) lines.push(await t("REWARD_BONUS", { percent, duration: await formatDuration(context, days * DAY) }));
	if (roleId) lines.push(await t("REWARD_ROLE", { role: `<@&${roleId}>` }));
	if (text) lines.push(text);

	return lines.map(line => `- ${line}`).join("\n");
};

const announce = async (guild: Guild, { channelId }: Goal, content: string, users: string[] = []) => {
	const channel = await guild.channels.fetch(channelId).catch(() => null);
	if (!channel?.isSendable()) return;

	await channel
		.send({
			...containerMessage(createContainer().addTextDisplayComponents(createText(content))),
			allowedMentions: { users },
		})
		.catch(error => logger.warn(`[Goal] Can't post to ${channelId}:`, error.message));
};

export const createGoal = async (guild: Guild, input: GoalInput) => {
	let goal: Goal;
	try {
		goal = (await GoalModel.create({ ...input, guildId: guild.id })).toObject();
	} catch (error) {
		if ((error as { code?: unknown }).code === UNIQUE_ERROR) return false;
		throw error;
	}

	const t = createT(guild, "economy/goal");
	const lines = [
		`## 🎯 ${await t("NEW", { title: escapeMarkdown(goal.title) })}`,
		await t("TARGET", { credits: await formatCredits(guild, goal.target) }),
	];
	if (goal.endsAt) lines.push(await t("ENDS", { time: `<t:${Math.floor(goal.endsAt.getTime() / 1000)}:R>` }));
	lines.push(`**${await t("REWARD")}**`, await describeReward(guild, goal.reward), `-# ${await t("HOW")}`);

	await announce(guild, goal, lines.join("\n"));

	return true;
};

export const moveGoal = async (guildId: string, channelId: string) =>
	!!(await GoalModel.findOneAndUpdate({ guildId, ended: false }, { channelId }).lean());

/** Role requests can take a while on a big server, nobody waits for them */
const giveRoles = async (guild: Guild, { _id, entries, reward }: Goal) => {
	const role = reward.roleId ? guild.roles.cache.get(reward.roleId) : undefined;
	// The role could get new permissions after the goal was made
	if (!role || !isSelfRole(role)) {
		if (reward.roleId) logger.warn(`[Goal] Can't give the role ${reward.roleId} of ${_id}`);
		return;
	}

	for (const { userId } of entries) {
		const member = await guild.members.fetch(userId).catch(() => null);
		await member?.roles.add(role, "Server goal").catch(error => {
			logger.warn(`[Goal] Can't give the role to ${userId} in ${guild.id}:`, error.message);
		});
	}
};

const reachGoal = async (guild: Guild, { _id, reward }: Goal) => {
	const goal = await GoalModel.findOneAndUpdate(
		{ _id, ended: false },
		{ ended: true, bonusUntil: reward.percent ? new Date(Date.now() + reward.days * DAY) : null },
		{ returnDocument: "after" },
	).lean();
	if (!goal) return;

	recordCredits(guild.id, "goal", -goal.collected);
	void giveRoles(guild, goal).catch(error => logger.error(`[Goal] Failed to give the roles of ${_id}:`, error));

	const t = createT(guild, "economy/goal");
	const top = topEntries(goal, TOP_SIZE);
	const thanks = await Promise.all(
		top.map(async ({ userId, amount }, i) => `${i + 1}. <@${userId}> - ${await formatCredits(guild, amount)}`),
	);
	const lines = [
		`## 🎉 ${await t("REACHED", { title: escapeMarkdown(goal.title) })}`,
		await t("REACHED_TEXT", { credits: await formatCredits(guild, goal.collected), members: goal.entries.length }),
		`**${await t("REWARD")}**`,
		await describeReward(guild, goal.reward),
		`**${await t("TOP")}**`,
		...thanks,
	];

	await announce(
		guild,
		goal,
		lines.join("\n"),
		top.map(entry => entry.userId),
	);
};

const returnCredits = async (guild: Guild, filter: QueryFilter<Goal>, reason: "FAILED" | "CANCELLED") => {
	const goal = await GoalModel.findOneAndUpdate(
		{ ...filter, ended: false, $expr: { $lt: ["$collected", "$target"] } },
		{ ended: true },
		{ returnDocument: "after" },
	).lean();
	if (!goal) return false;

	const t = createT(guild, "economy/goal");
	const label = await t("TRANSACTION");
	for (const { userId, amount } of goal.entries)
		try {
			await giveCredits(await useClient().getMemberData(guild.id, userId), amount, label);
		} catch (error) {
			logger.error(`[Goal] Can't return the credits of ${goal._id} to ${userId}:`, error);
		}

	await GoalModel.deleteOne({ _id: goal._id });
	await announce(guild, goal, `🎯 ${await t(reason, { title: escapeMarkdown(goal.title) })}`);

	return true;
};

export const cancelGoal = (guild: Guild) => returnCredits(guild, { guildId: guild.id }, "CANCELLED");

const addEntry = (goal: Goal, userId: string, given: number, amount: number) =>
	GoalModel.findOneAndUpdate(
		{
			_id: goal._id,
			ended: false,
			$or: [{ endsAt: null }, { endsAt: { $gt: new Date() } }],
			collected: { $lte: goal.target - amount },
			...(given ? { entries: { $elemMatch: { userId, amount: given } } } : { "entries.userId": { $ne: userId } }),
		},
		given
			? { $inc: { collected: amount, "entries.$.amount": amount } }
			: { $inc: { collected: amount }, $push: { entries: { userId, amount } } },
		{ returnDocument: "after" },
	).lean();

/** Takes only as much as the goal and the member's limit have room for */
export const contribute = async (member: GuildMember, wanted: number): Promise<GoalResult> => {
	const { guild, id } = member;
	const memberData = await useClient().getMemberData(guild.id, id);
	const label = await createT(guild, "economy/goal")("TRANSACTION");

	// Someone else can chip in between reading the goal and changing it
	for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
		const goal = await getGoal(guild.id);
		if (!goal || goal.collected >= goal.target || (goal.endsAt && goal.endsAt.getTime() <= Date.now()))
			return fail("CLOSED");

		const given = givenBy(goal, id);
		const room = maxPerMember(goal) - given;
		if (room <= 0) return fail("LIMIT");

		const amount = Math.min(wanted, room, goal.target - goal.collected);
		if (!(await takeCredits(memberData, amount, label))) return fail("NOT_ENOUGH");

		let updated: Goal | null;
		try {
			updated = await addEntry(goal, id, given, amount);
		} catch (error) {
			await giveCredits(memberData, amount, label);
			throw error;
		}

		if (updated) {
			// If this fails, the task that checks goals finishes it
			if (updated.collected >= updated.target)
				await reachGoal(guild, updated).catch(error => logger.error(`[Goal] Failed ${goal._id}:`, error));

			return { ok: true, amount, total: given + amount };
		}

		await giveCredits(memberData, amount, label);
	}

	return fail("BUSY");
};

export const checkGoals = async () => {
	const { guilds } = useClient();
	const goals = await GoalModel.find({
		ended: false,
		$or: [{ endsAt: { $ne: null, $lte: new Date() } }, { $expr: { $gte: ["$collected", "$target"] } }],
	}).lean();

	for (const goal of goals) {
		// Waits until Discord is back, or until the bot is added to the server again
		const guild = guilds.cache.get(goal.guildId);
		if (!guild?.available) continue;

		const isReached = goal.collected >= goal.target;
		await (isReached ? reachGoal(guild, goal) : returnCredits(guild, { _id: goal._id }, "FAILED")).catch(error =>
			logger.error(`[Goal] Failed to end ${goal._id}:`, error),
		);
	}
};
