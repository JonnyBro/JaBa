import UserModel, { RemindRepeat, UserReminds } from "@/models/UserModel.js";
import useClient from "@/utils/use-client.js";

export const MAX_REMINDS = 25;
export const MAX_REMIND_MESSAGE = 1000;
export const MIN_REMIND_AHEAD_MS = 60_000;
export const MAX_REMIND_AHEAD_MS = 5 * 365 * 24 * 60 * 60 * 1000;
export const REMIND_STOP_ID = "REMIND_STOP";

export const isValidRemindDelay = (delay: number) => delay >= MIN_REMIND_AHEAD_MS && delay <= MAX_REMIND_AHEAD_MS;

type RemindInput = {
	message: string;
	/** Milliseconds */
	sendAt: number;
	repeat?: RemindRepeat | null;
	/** Keeps the local time of repeats when the clocks change */
	timeZone?: string;
	url?: string;
	/** Any code findLanguage() understands */
	language?: unknown;
};

/** Null when the user already has too many of them */
export const addRemind = async (
	userId: string,
	{ message, sendAt, repeat = null, timeZone = "UTC", url, language }: RemindInput,
) => {
	const seconds = Math.floor(sendAt / 1000);
	const remind: UserReminds = {
		message,
		createdAt: Math.floor(Date.now() / 1000),
		sendAt: seconds,
		url: url ?? null,
		repeat,
		startAt: seconds,
		timeZone,
		language: useClient().i18n.findLanguage(language) ?? null,
	};

	// Creates the user when it's their first time
	await useClient().getUserData(userId);
	const result = await UserModel.updateOne(
		{ id: userId, [`reminds.${MAX_REMINDS - 1}`]: { $exists: false } },
		{ $push: { reminds: remind } },
	);

	return result.modifiedCount ? remind : null;
};

/** Reminders have no id, the pair of timestamps tells them apart */
export const removeRemind = async (userId: string, createdAt: number, sendAt: number) => {
	const result = await UserModel.updateOne({ id: userId }, { $pull: { reminds: { createdAt, sendAt } } });

	return !!result.modifiedCount;
};

/** The time of the next one changes, so a repeating reminder is found by its start */
export const stopRepeating = async (userId: string, createdAt: number, startAt: number) => {
	const result = await UserModel.updateOne(
		{ id: userId },
		{ $pull: { reminds: { createdAt, startAt, repeat: { $ne: null } } } },
	);

	return !!result.modifiedCount;
};
