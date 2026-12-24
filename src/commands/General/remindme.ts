import { editReplyError, getLocalizations, getLocalizedDesc, getNoun, translateContext } from "@/helpers/functions.js";
import { parseDuration } from "@/helpers/duration.js";
import { addRemind, isValidRemindDelay, MAX_REMIND_MESSAGE, MAX_REMINDS } from "@/helpers/reminds.js";
import { REMIND_REPEATS, RemindRepeat } from "@/models/UserModel.js";
import { AutocompleteProps, CommandData, SlashCommandProps } from "@/types.js";
import { containerMessage, createContainer, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ApplicationCommandOptionType,
	ApplicationIntegrationType,
	InteractionContextType,
	MessageFlags,
} from "discord.js";

const client = useClient();

export const data: CommandData = {
	name: "remindme",
	...getLocalizedDesc("general/remindme:DESCRIPTION"),
	// eslint-disable-next-line camelcase
	integration_types: [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall],
	contexts: [InteractionContextType.BotDM, InteractionContextType.Guild, InteractionContextType.PrivateChannel],
	options: [
		{
			name: "message",
			...getLocalizedDesc("common:MESSAGE"),
			type: ApplicationCommandOptionType.String,
			// eslint-disable-next-line camelcase
			max_length: MAX_REMIND_MESSAGE,
			required: true,
		},
		{
			name: "time",
			...getLocalizedDesc("general/remindme:TIME"),
			type: ApplicationCommandOptionType.String,
			autocomplete: true,
			required: true,
		},
		{
			name: "repeat",
			...getLocalizedDesc("general/remindme:REPEAT"),
			type: ApplicationCommandOptionType.String,
			choices: REMIND_REPEATS.map(repeat => ({
				name: client.i18n.translate(`general/remindme:REPEATS:${repeat}`),
				// eslint-disable-next-line camelcase
				name_localizations: getLocalizations(`general/remindme:REPEATS:${repeat}`),
				value: repeat,
			})),
		},
	],
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const time = interaction.options.getString("time", true);
	const message = interaction.options.getString("message", true);
	const duration = parseDuration(time);

	// Cron jobs run every minute, so we can't do seconds here
	if (!duration || !isValidRemindDelay(duration)) return editReplyError(interaction, "general/remindme:ERROR_TIME");

	const repeat = interaction.options.getString("repeat") as RemindRepeat | null;
	const reminder = await addRemind(interaction.user.id, {
		message,
		sendAt: Date.now() + duration,
		repeat,
		language: interaction.locale,
	});
	if (!reminder) return editReplyError(interaction, "general/remindme:TOO_MANY", { max: MAX_REMINDS });

	const details = [`${await translateContext(interaction, "general/remindme:EMBED_TIME")} <t:${reminder.sendAt}:R>`];
	if (repeat) details.push(`🔁 ${await translateContext(interaction, `general/remindme:REPEATS:${repeat}`)}`);

	const container = createContainer().addTextDisplayComponents(
		createText(`## ⏰ ${await translateContext(interaction, "general/remindme:EMBED_SAVED")}`),
		createText(`-# ${details.join(" | ")}`),
		createText(reminder.message),
	);

	await interaction.editReply(containerMessage(container));
};

export const autocompleteRun = async ({ interaction }: AutocompleteProps) => {
	let query: string | number = interaction.options.getFocused();

	if (isNaN(Number(query)))
		return await interaction.respond([
			{
				name: query.toString(),
				value: query.toString(),
			},
		]);

	query = Number(query);

	const results = [
		{
			name: `${query} ${getNoun(query, [
				await translateContext(interaction, "misc:NOUNS:MINUTES:1"),
				await translateContext(interaction, "misc:NOUNS:MINUTES:2"),
				await translateContext(interaction, "misc:NOUNS:MINUTES:5"),
			])}`,
			value: `${query}m`,
		},
		{
			name: `${query} ${getNoun(query, [
				await translateContext(interaction, "misc:NOUNS:HOURS:1"),
				await translateContext(interaction, "misc:NOUNS:HOURS:2"),
				await translateContext(interaction, "misc:NOUNS:HOURS:5"),
			])}`,
			value: `${query}h`,
		},
		{
			name: `${query} ${getNoun(query, [
				await translateContext(interaction, "misc:NOUNS:DAYS:1"),
				await translateContext(interaction, "misc:NOUNS:DAYS:2"),
				await translateContext(interaction, "misc:NOUNS:DAYS:5"),
			])}`,
			value: `${query}d`,
		},
	];

	await interaction.respond(results);
};
