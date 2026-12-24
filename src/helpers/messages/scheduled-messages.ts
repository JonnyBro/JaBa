import { sendDashboardMessage } from "@/helpers/messages/dashboard-messages.js";
import logger from "@/helpers/logger.js";
import { nextRepeat } from "@/helpers/repeat.js";
import ScheduledMessageModel from "@/models/ScheduledMessageModel.js";
import useClient from "@/utils/use-client.js";
import { Types } from "mongoose";

const sendScheduled = async (id: Types.ObjectId) => {
	const entry = await ScheduledMessageModel.findById(id);
	const guild = entry && useClient().guilds.cache.get(entry.guildId);
	if (!guild) return;

	const { repeat, sendAt, timeZone, author } = entry;

	// Claimed before sending: a crash in the middle leaves it failed instead of sending it twice
	const claimed = await ScheduledMessageModel.updateOne(
		{ _id: id, sendAt, failed: false },
		repeat ? { sendAt: new Date(nextRepeat(sendAt.getTime(), repeat, timeZone)) } : { failed: true, error: null },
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
