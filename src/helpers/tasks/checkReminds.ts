import logger from "@/helpers/logger.js";
import { REMIND_STOP_ID, removeRemind } from "@/helpers/reminds.js";
import { nextRepeat } from "@/helpers/repeat.js";
import UserModel, { UserReminds } from "@/models/UserModel.js";
import { CronTaskData } from "@/types.js";
import { containerMessage, createContainer, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, DiscordAPIError } from "discord.js";

const client = useClient();

const buildRemind = (remind: UserReminds) => {
	const lng = remind.language ?? undefined;
	const t = (key: string) => client.i18n.translate(`general/remindme:${key}`, { lng });

	const container = createContainer().addTextDisplayComponents(
		createText(`## ⏰ ${t("EMBED_TITLE")}`),
		createText(remind.message),
		createText(`-# ${t("EMBED_CREATED")} <t:${remind.createdAt}:f>`),
	);

	const buttons: ButtonBuilder[] = [];
	if (remind.url)
		buttons.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(t("GO_TO_MESSAGE")).setURL(remind.url));
	if (remind.repeat)
		buttons.push(
			new ButtonBuilder()
				.setCustomId(`${REMIND_STOP_ID}:${remind.createdAt}:${remind.startAt}`)
				.setStyle(ButtonStyle.Secondary)
				.setLabel(t("STOP")),
		);
	if (buttons.length) container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));

	return containerMessage(container);
};

/** Moves a repeating reminder to its next time, false if it was deleted meanwhile */
const reschedule = async (userId: string, { createdAt, sendAt, startAt, repeat, timeZone }: UserReminds) => {
	const next = Math.floor(nextRepeat((startAt ?? sendAt) * 1000, repeat!, timeZone ?? "UTC") / 1000);
	const result = await UserModel.updateOne(
		{ id: userId, reminds: { $elemMatch: { createdAt, sendAt } } },
		{ $set: { "reminds.$.sendAt": next } },
	);

	return !!result.modifiedCount;
};

/** False when it's worth trying again. Closed DMs and deleted accounts (4xx) aren't, they'd be retried forever */
const deliver = async (userId: string, remind: UserReminds) => {
	const message = buildRemind(remind);

	try {
		const user = await client.users.fetch(userId);
		await user.send(message);

		return true;
	} catch (error) {
		logger.warn(`[checkReminds] Can't send a remind to ${userId}:`, (error as Error).message);

		return error instanceof DiscordAPIError && error.status < 500;
	}
};

export const data: CronTaskData = {
	name: "checkReminds",
	task: async () => {
		const now = Math.floor(Date.now() / 1000);
		const users = await UserModel.find({ "reminds.sendAt": { $lte: now } }, { id: 1, reminds: 1 }).lean();

		for (const userData of users)
			try {
				for (const remind of userData.reminds.filter(r => r.sendAt <= now)) {
					// Before sending, so a crash in the middle doesn't send it twice
					if (remind.repeat && !(await reschedule(userData.id, remind))) continue;

					const done = await deliver(userData.id, remind);

					if (done && !remind.repeat) await removeRemind(userData.id, remind.createdAt, remind.sendAt);
					// The repeating one has already moved on, so the missed time is tried again as a separate reminder
					if (!done && remind.repeat)
						await UserModel.updateOne(
							{ id: userData.id },
							{ $push: { reminds: { ...remind, repeat: null } } },
						);
				}
			} catch (e) {
				logger.error(`[checkReminds] Error in user ${userData.id}:`, e);
			}
	},
	schedule: "* * * * *",
};
