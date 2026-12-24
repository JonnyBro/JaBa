import { getLocalizedDesc, replyError, replySuccess, shortenString, translateContext } from "@/helpers/functions.js";
import { REMIND_STOP_ID, removeRemind, stopRepeating } from "@/helpers/reminds.js";
import UserModel, { UserReminds } from "@/models/UserModel.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import { componentRouter } from "@/utils/component-router.js";
import { containerMessage, createContainer, createSeparator, createText } from "@/utils/create-container.js";
import {
	ActionRowBuilder,
	ApplicationIntegrationType,
	Interaction,
	InteractionContextType,
	MessageFlags,
	StringSelectMenuBuilder,
} from "discord.js";

const DELETE_ID = "REMIND_DELETE";
/** Discord allows 4000 characters per message, so with a long list each reminder gets less */
const MAX_TEXT = 3600;
const MAX_LINE = 300;
/** Number, dates and the repeat */
const DETAILS_LENGTH = 90;

export const data: CommandData = {
	name: "reminds",
	...getLocalizedDesc("general/reminds:DESCRIPTION"),
	// eslint-disable-next-line camelcase
	integration_types: [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall],
	contexts: [InteractionContextType.BotDM, InteractionContextType.Guild, InteractionContextType.PrivateChannel],
	options: [],
};

const buildList = async (interaction: Interaction) => {
	const t = (key: string) => translateContext(interaction, key);
	const userData = await UserModel.findOne({ id: interaction.user.id }, { reminds: 1 }).lean();
	const reminds = (userData?.reminds ?? []).sort((a, b) => a.sendAt - b.sendAt);

	const container = createContainer().addTextDisplayComponents(
		createText(`## ⏰ ${await t("general/reminds:REMINDS_LIST")}`),
	);
	if (!reminds.length)
		return containerMessage(container.addTextDisplayComponents(createText(await t("general/reminds:NO_REMINDS"))));

	const maxMessage = Math.min(Math.floor(MAX_TEXT / reminds.length) - DETAILS_LENGTH, MAX_LINE);
	const lines = await Promise.all(
		reminds.map(async ({ message, sendAt, repeat }: UserReminds, i) => {
			const repeats = repeat ? ` | 🔁 ${await t(`general/remindme:REPEATS:${repeat}`)}` : "";

			return `**${i + 1}.** <t:${sendAt}:f> (<t:${sendAt}:R>)${repeats}\n${shortenString(message, maxMessage)}`;
		}),
	);

	container
		.addTextDisplayComponents(createText(lines.join("\n\n")))
		.addSeparatorComponents(createSeparator())
		.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(DELETE_ID)
					.setPlaceholder(await t("general/reminds:DELETE"))
					.setOptions(
						reminds.map(({ message, createdAt, sendAt }, i) => ({
							label: shortenString(`${i + 1}. ${message.replace(/\s+/g, " ")}`, 100),
							// Two values can't be the same, the number is only there for that
							value: `${createdAt}:${sendAt}:${i}`,
						})),
					),
			),
		);

	return containerMessage(container);
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	await interaction.editReply(await buildList(interaction));
};

componentRouter.register(DELETE_ID, async interaction => {
	if (!interaction.isStringSelectMenu()) return;

	const [createdAt, sendAt] = interaction.values[0].split(":").map(Number);
	const removed = await removeRemind(interaction.user.id, createdAt, sendAt);

	await interaction.update(await buildList(interaction));
	await interaction.followUp({
		content: await translateContext(interaction, `general/reminds:${removed ? "DELETED" : "NOT_FOUND"}`),
		flags: MessageFlags.Ephemeral,
	});
});

// The button under a repeating reminder in DMs
componentRouter.register(REMIND_STOP_ID, async interaction => {
	if (!interaction.isButton()) return;

	const [, createdAt, startAt] = interaction.customId.split(":").map(Number);
	const stopped = await stopRepeating(interaction.user.id, createdAt, startAt);

	if (stopped) await replySuccess(interaction, "general/reminds:STOPPED");
	else await replyError(interaction, "general/reminds:NOT_FOUND");
});
