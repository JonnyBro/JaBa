import { sendDashboardMessage } from "@/helpers/dashboard-messages.js";
import logger from "@/helpers/logger.js";
import ScheduledMessageModel, { Repeat } from "@/models/ScheduledMessageModel.js";
import useClient from "@/utils/use-client.js";
import { Types } from "mongoose";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const REPEAT_DAYS: Record<Repeat, number> = { daily: 1, weekly: 7 };

export const isTimeZone = (value: unknown): value is string => {
	if (typeof value !== "string") return false;

	try {
		new Intl.DateTimeFormat("en-US", { timeZone: value });
		return true;
	} catch {
		return false;
	}
};

const zoneOffset = (time: number, timeZone: string) => {
	const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
		.formatToParts(time)
		.find(part => part.type === "timeZoneName")!.value;

	// "GMT+03:00", or just "GMT" for zero
	const [, sign, hours, minutes] = name.match(/([+-])(\d+):(\d+)/) ?? [];
	return sign ? Number(`${sign}1`) * (Number(hours) * 60 + Number(minutes)) * MINUTE : 0;
};

/** The first repeat after `now` at the same local time, the ones missed while the bot was off are skipped */
export const nextSend = (sendAt: number, repeat: Repeat, timeZone: string, now = Date.now()) => {
	const step = REPEAT_DAYS[repeat] * DAY;
	const offset = zoneOffset(sendAt, timeZone);

	for (let time = sendAt + step; ; time += step) {
		const local = time + offset - zoneOffset(time, timeZone);
		if (local > now) return local;
	}
};

const sendScheduled = async (id: Types.ObjectId) => {
	const entry = await ScheduledMessageModel.findById(id);
	const guild = entry && useClient().guilds.cache.get(entry.guildId);
	if (!guild) return;

	const { repeat, sendAt, timeZone, author } = entry;

	// Claimed before sending: a crash in the middle leaves it failed instead of sending it twice
	const claimed = await ScheduledMessageModel.updateOne(
		{ _id: id, sendAt, failed: false },
		repeat ? { sendAt: new Date(nextSend(sendAt.getTime(), repeat, timeZone)) } : { failed: true, error: null },
	);
	if (!claimed.modifiedCount) return;

	const files = entry.files.map(({ key, name, data }) => ({ key, name, data: Buffer.from(data) }));
	const result = await sendDashboardMessage(
		guild,
		{ id: author.id, name: author.name, avatar: author.avatar },
		entry.channelId,
		entry.message,
		files,
	).catch(error => {
		logger.error(`[Messages] Failed to send the scheduled message ${id}:`, error);
		return "Something went wrong while sending";
	});

	const error = typeof result === "string" ? result : null;
	if (!error && !repeat) await ScheduledMessageModel.deleteOne({ _id: id, failed: true });
	else await ScheduledMessageModel.updateOne({ _id: id }, { error });
};

export const sendDueMessages = async () => {
	const due = await ScheduledMessageModel.find(
		{
			failed: false,
			sendAt: { $lte: new Date() },
			guildId: { $in: [...useClient().guilds.cache.keys()] },
		},
		{ _id: 1 },
	)
		.sort({ sendAt: 1 })
		.lean();

	for (const { _id } of due)
		await sendScheduled(_id).catch(error => logger.error(`[Messages] Failed to process ${_id}:`, error));
};
