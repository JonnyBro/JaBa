import { createT, editReplyError, getLocalizedDesc } from "@/helpers/functions.js";
import { shortenUrl } from "@/helpers/shorten-url.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import { containerMessage, createContainer, createText } from "@/utils/create-container.js";
import {
	ApplicationCommandOptionType,
	ApplicationIntegrationType,
	InteractionContextType,
	MessageFlags,
} from "discord.js";

export const data: CommandData = {
	name: "shorturl",
	...getLocalizedDesc("general/shorturl:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall],
	contexts: [InteractionContextType.BotDM, InteractionContextType.Guild, InteractionContextType.PrivateChannel],
	options: [
		{
			name: "url",
			...getLocalizedDesc("common:URL"),
			type: ApplicationCommandOptionType.String,
			required: true,
		},
		{
			name: "ephemeral",
			...getLocalizedDesc("misc:EPHEMERAL_RESPONSE"),
			type: ApplicationCommandOptionType.Boolean,
		},
	],
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply({
		flags: interaction.options.getBoolean("ephemeral") ? MessageFlags.Ephemeral : undefined,
	});

	const url = interaction.options.getString("url", true);
	if (!url.startsWith("http")) return editReplyError(interaction, "general/shorturl:NOT_A_LINK");

	const short = await shortenUrl(url);
	if (!short.url) return editReplyError(interaction, `general/shorturl:${short.error}`);

	const t = createT(interaction, "general/shorturl");
	const container = createContainer().addTextDisplayComponents(
		createText(`### ${short.url}`),
		createText(`-# ${await t("common:DESTINATION")}: ${url}`),
	);

	await interaction.editReply(containerMessage(container));
};
