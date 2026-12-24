import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { formatCredits, giveCredits, takeCredits } from "@/helpers/economy/economy.js";
import { DAY } from "@/helpers/economy/shop.js";
import { createT } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import { giveTitle } from "@/helpers/profile/titles.js";
import LotteryModel, { ILotterySchema, LotteryEntry } from "@/models/LotteryModel.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import { createContainer, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import { Guild, GuildMember, MessageFlags } from "discord.js";
import { randomInt } from "node:crypto";

const MEMBERS_CHUNK = 100;
const UNIQUE_ERROR = 11000;

type Lottery = ILotterySchema;
export type LotteryError = "DISABLED" | "PRICE_CHANGED" | "NOT_ENOUGH" | "LIMIT" | "CLOSED";
export type TicketResult = { ok: true; tickets: number; chance: number } | { ok: false; error: LotteryError };

const fail = (error: LotteryError): TicketResult => ({ ok: false, error });

export const countTickets = (entries: LotteryEntry[]) => entries.reduce((sum, entry) => sum + entry.tickets, 0);

export const getPrize = ({ entries, ticketPrice, fee }: Pick<Lottery, "entries" | "ticketPrice" | "fee">) => {
	const pot = countTickets(entries) * ticketPrice;

	return pot - Math.floor((pot * fee) / 100);
};

export const getLottery = (guildId: string) => LotteryModel.findOne({ guildId, ended: false }).lean();

export const getLastLottery = (guildId: string) =>
	LotteryModel.findOne({ guildId, ended: true, winnerId: { $ne: null } })
		.sort({ drawsAt: -1 })
		.lean();

const startLottery = async (guildId: string, channelId: string) => {
	const { ticketPrice, fee, days } = (await getEconomySettings(guildId)).lottery;

	try {
		const lottery = await LotteryModel.create({
			guildId,
			channelId,
			ticketPrice,
			fee,
			drawsAt: new Date(Date.now() + days * DAY),
		});

		return lottery.toObject();
	} catch (error) {
		if ((error as { code?: unknown }).code !== UNIQUE_ERROR) throw error;

		// Someone else bought the first ticket at the same moment
		return getLottery(guildId);
	}
};

const addTickets = async (lottery: Lottery, userId: string, count: number, limit: number) => {
	const open = { _id: lottery._id, ended: false, drawsAt: { $gt: new Date() } };
	const options = { returnDocument: "after" } as const;

	return (
		(await LotteryModel.findOneAndUpdate(
			{ ...open, entries: { $elemMatch: { userId, tickets: { $lte: limit - count } } } },
			{ $inc: { "entries.$.tickets": count } },
			options,
		).lean()) ??
		(await LotteryModel.findOneAndUpdate(
			{ ...open, "entries.userId": { $ne: userId } },
			{ $push: { entries: { userId, tickets: count } } },
			options,
		).lean())
	);
};

/** `price` is what the member saw on the button, an old message can show a price that is no longer right */
export const buyTickets = async (
	member: GuildMember,
	channelId: string,
	count: number,
	price: number,
): Promise<TicketResult> => {
	const guildId = member.guild.id;
	const settings = (await getEconomySettings(guildId)).lottery;
	if (!settings.enabled) return fail("DISABLED");
	if (count > settings.maxTickets) return fail("LIMIT");

	const memberData = await useClient().getMemberData(guildId, member.id);
	const current = await getLottery(guildId);
	if ((current ?? settings).ticketPrice !== price) return fail("PRICE_CHANGED");
	if (memberData.money < price * count) return fail("NOT_ENOUGH");

	const lottery = current ?? (await startLottery(guildId, channelId));
	if (!lottery || lottery.drawsAt.getTime() <= Date.now()) return fail("CLOSED");
	if (lottery.ticketPrice !== price) return fail("PRICE_CHANGED");

	const label = await createT(member.guild, "economy/lottery")("TRANSACTION");
	if (!(await takeCredits(memberData, price * count, label))) return fail("NOT_ENOUGH");

	let updated: Lottery | null;
	try {
		updated = await addTickets(lottery, member.id, count, settings.maxTickets);
	} catch (error) {
		await giveCredits(memberData, price * count, label);
		throw error;
	}

	if (!updated) {
		await giveCredits(memberData, price * count, label);
		return fail(lottery.drawsAt.getTime() <= Date.now() ? "CLOSED" : "LIMIT");
	}

	const { tickets } = updated.entries.find(entry => entry.userId === member.id)!;

	return { ok: true, tickets, chance: (tickets / countTickets(updated.entries)) * 100 };
};

/** Only those who are still on the server can win */
const getPresentEntries = async (guild: Guild, entries: LotteryEntry[]) => {
	const present: LotteryEntry[] = [];

	for (let i = 0; i < entries.length; i += MEMBERS_CHUNK) {
		const chunk = entries.slice(i, i + MEMBERS_CHUNK);
		const members = await guild.members.fetch({ user: chunk.map(entry => entry.userId) });
		present.push(...chunk.filter(entry => members.has(entry.userId)));
	}

	return present;
};

const pickWinner = (entries: LotteryEntry[]) => {
	let ticket = randomInt(countTickets(entries));

	return entries.find(entry => (ticket -= entry.tickets) < 0)!.userId;
};

const announce = async (guild: Guild, lottery: Lottery, content: string) => {
	const channel = await guild.channels.fetch(lottery.channelId).catch(() => null);
	if (!channel?.isSendable()) return;

	await channel
		.send({
			flags: MessageFlags.IsComponentsV2,
			components: [createContainer().addTextDisplayComponents(createText(content))],
			allowedMentions: { users: lottery.winnerId ? [lottery.winnerId] : [] },
		})
		.catch(error => logger.warn(`[Lottery] Can't announce ${lottery._id}:`, error.message));
};

const refund = async (guild: Guild, lottery: Lottery, label: string) => {
	for (const { userId, tickets } of lottery.entries)
		try {
			const memberData = await useClient().getMemberData(guild.id, userId);
			await giveCredits(memberData, tickets * lottery.ticketPrice, label);
		} catch (error) {
			logger.error(`[Lottery] Can't return the credits of ${lottery._id} to ${userId}:`, error);
		}
};

const drawLottery = async (guild: Guild, { _id, entries }: Lottery) => {
	const present = await getPresentEntries(guild, entries);
	const winnerId = entries.length > 1 && present.length ? pickWinner(present) : null;

	const lottery = await LotteryModel.findOneAndUpdate(
		{ _id, ended: false },
		{ ended: true, winnerId },
		{ returnDocument: "after" },
	).lean();
	if (!lottery) return false;

	const t = createT(guild, "economy/lottery");
	const label = await t("TRANSACTION");

	if (!winnerId) {
		await refund(guild, lottery, label);
		await LotteryModel.deleteOne({ _id });
		if (lottery.entries.length) await announce(guild, lottery, `🎟️ ${await t("REFUNDED")}`);

		return true;
	}

	const prize = getPrize(lottery);
	const memberData = await useClient().getMemberData(guild.id, winnerId);
	await giveCredits(memberData, prize, label);
	await giveTitle(memberData, "lucky");
	await LotteryModel.updateOne({ _id }, { prize });

	// The rest only moved from members to the winner
	recordCredits(guild.id, "lottery", prize - countTickets(lottery.entries) * lottery.ticketPrice);

	// Only the last winner is shown
	await LotteryModel.deleteMany({ guildId: guild.id, ended: true, _id: { $ne: _id } });

	const winnerTickets = lottery.entries.find(entry => entry.userId === winnerId)!.tickets;
	const result = await t("WINNER", {
		user: `<@${winnerId}>`,
		credits: await formatCredits(guild, prize),
		tickets: winnerTickets,
		total: countTickets(lottery.entries),
	});

	await announce(guild, lottery, `🎉 ${result}\n-# ${await t("NEXT")}`);

	return true;
};

/** These answer whether there was a lottery to end */
export const drawNow = async (guild: Guild) => {
	const lottery = await getLottery(guild.id);

	return !!lottery && drawLottery(guild, lottery);
};

/** Changes where the result goes, for example when the old channel was deleted */
export const moveLottery = async (guildId: string, channelId: string) =>
	!!(await LotteryModel.findOneAndUpdate({ guildId, ended: false }, { channelId }).lean());

export const cancelLottery = async (guild: Guild) => {
	const lottery = await LotteryModel.findOneAndUpdate(
		{ guildId: guild.id, ended: false },
		{ ended: true },
		{ returnDocument: "after" },
	).lean();
	if (!lottery) return false;

	const t = createT(guild, "economy/lottery");
	await refund(guild, lottery, await t("TRANSACTION"));
	await LotteryModel.deleteOne({ _id: lottery._id });
	await announce(guild, lottery, `🎟️ ${await t("CANCELLED")}`);

	return true;
};

export const drawLotteries = async () => {
	const { guilds } = useClient();
	const lotteries = await LotteryModel.find({ ended: false, drawsAt: { $lte: new Date() } }).lean();

	for (const lottery of lotteries) {
		// Waits until Discord is back, or until the bot is added to the server again
		const guild = guilds.cache.get(lottery.guildId);
		if (!guild?.available) continue;

		await drawLottery(guild, lottery).catch(error =>
			logger.error(`[Lottery] Failed to draw ${lottery._id}:`, error),
		);
	}
};
