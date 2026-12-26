import { parseBirthdate } from "@/helpers/birthdate.js";
import { editReplyError, editReplySuccess, getLocalizedDesc } from "@/helpers/functions.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import useClient from "@/utils/use-client.js";
import {
	ApplicationCommandOptionType,
	ApplicationIntegrationType,
	InteractionContextType,
	MessageFlags,
} from "discord.js";

const client = useClient();

export const data: CommandData = {
	name: "birthdate",
	...getLocalizedDesc("economy/birthdate:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall],
	contexts: [InteractionContextType.BotDM, InteractionContextType.Guild, InteractionContextType.PrivateChannel],
	options: [
		{
			name: "clear",
			...getLocalizedDesc("economy/birthdate:CLEAR"),
			type: ApplicationCommandOptionType.Subcommand,
			options: [
				{
					name: "ephemeral",
					type: ApplicationCommandOptionType.Boolean,
					...getLocalizedDesc("misc:EPHEMERAL_RESPONSE"),
				},
			],
		},
		{
			name: "set",
			...getLocalizedDesc("economy/birthdate:SET"),
			type: ApplicationCommandOptionType.Subcommand,
			options: [
				{
					name: "day",
					...getLocalizedDesc("economy/birthdate:DAY"),
					type: ApplicationCommandOptionType.Integer,
					required: true,
				},
				{
					name: "month",
					...getLocalizedDesc("economy/birthdate:MONTH"),
					type: ApplicationCommandOptionType.Integer,
					required: true,
					choices: [
						{ name: client.i18n.translate("misc:MONTHS:JANUARY"), value: 1 },
						{ name: client.i18n.translate("misc:MONTHS:FEBRUARY"), value: 2 },
						{ name: client.i18n.translate("misc:MONTHS:MARCH"), value: 3 },
						{ name: client.i18n.translate("misc:MONTHS:APRIL"), value: 4 },
						{ name: client.i18n.translate("misc:MONTHS:MAY"), value: 5 },
						{ name: client.i18n.translate("misc:MONTHS:JUNE"), value: 6 },
						{ name: client.i18n.translate("misc:MONTHS:JULY"), value: 7 },
						{ name: client.i18n.translate("misc:MONTHS:AUGUST"), value: 8 },
						{ name: client.i18n.translate("misc:MONTHS:SEPTEMBER"), value: 9 },
						{ name: client.i18n.translate("misc:MONTHS:OCTOBER"), value: 10 },
						{ name: client.i18n.translate("misc:MONTHS:NOVEMBER"), value: 11 },
						{ name: client.i18n.translate("misc:MONTHS:DECEMBER"), value: 12 },
					],
				},
				{
					name: "year",
					...getLocalizedDesc("economy/birthdate:YEAR"),
					type: ApplicationCommandOptionType.Integer,
					required: true,
				},
				{
					name: "hide_year",
					...getLocalizedDesc("economy/birthdate:HIDE_OPTION"),
					type: ApplicationCommandOptionType.Boolean,
				},
				{
					name: "ephemeral",
					type: ApplicationCommandOptionType.Boolean,
					...getLocalizedDesc("misc:EPHEMERAL_RESPONSE"),
				},
			],
		},
		{
			name: "hideyear",
			...getLocalizedDesc("economy/birthdate:HIDE_YEAR"),
			type: ApplicationCommandOptionType.Subcommand,
			options: [
				{
					name: "hide",
					...getLocalizedDesc("economy/birthdate:HIDE_OPTION"),
					type: ApplicationCommandOptionType.Boolean,
					required: true,
				},
				{
					name: "ephemeral",
					type: ApplicationCommandOptionType.Boolean,
					...getLocalizedDesc("misc:EPHEMERAL_RESPONSE"),
				},
			],
		},
	],
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply({
		flags: interaction.options.getBoolean("ephemeral") ? MessageFlags.Ephemeral : undefined,
	});

	const subcommand = interaction.options.getSubcommand();
	const userData = await client.getUserData(interaction.user.id);

	switch (subcommand) {
		case "clear":
			userData.set("birthdate", null);

			await userData.save();

			return editReplySuccess(interaction, "economy/birthdate:SUCCESS_CLEAR");
		case "hideyear": {
			const hide = interaction.options.getBoolean("hide", true);

			userData.set("hideAge", hide);
			await userData.save();

			return editReplySuccess(
				interaction,
				hide ? "economy/birthdate:YEAR_HIDDEN" : "economy/birthdate:YEAR_SHOWN",
			);
		}
		case "set": {
			const day = interaction.options.getInteger("day", true);
			const month = interaction.options.getInteger("month", true);
			const year = interaction.options.getInteger("year", true);
			const time = parseBirthdate(day, month, year);
			if (typeof time === "string") return editReplyError(interaction, `economy/birthdate:${time}`);

			userData.set("birthdate", time);

			const hide = interaction.options.getBoolean("hide_year");
			if (hide !== null) userData.set("hideAge", hide);

			await userData.save();

			return editReplySuccess(interaction, "economy/birthdate:SUCCESS", {
				date: `<t:${Math.floor(time / 1000)}:D>`,
			});
		}
	}
};
