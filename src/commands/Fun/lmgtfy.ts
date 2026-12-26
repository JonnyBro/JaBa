import { editReplyError, getLocalizedDesc } from "@/helpers/functions.js";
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
	name: "lmgtfy",
	...getLocalizedDesc("fun/lmgtfy:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall],
	contexts: [InteractionContextType.BotDM, InteractionContextType.Guild, InteractionContextType.PrivateChannel],
	options: [
		{
			name: "query",
			type: ApplicationCommandOptionType.String,
			...getLocalizedDesc("fun/lmgtfy:QUERY"),
			required: true,
		},
		{
			name: "short",
			type: ApplicationCommandOptionType.Boolean,
			...getLocalizedDesc("fun/lmgtfy:SHORT"),
		},
		{
			name: "ephemeral",
			type: ApplicationCommandOptionType.Boolean,
			...getLocalizedDesc("misc:EPHEMERAL_RESPONSE"),
		},
	],
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply({
		flags: interaction.options.getBoolean("ephemeral") ? MessageFlags.Ephemeral : undefined,
	});

	const query = interaction.options.getString("query", true).trim();
	let url = `https://letmegooglethat.com/?q=${encodeURIComponent(query)}`;

	if (interaction.options.getBoolean("short")) {
		const short = await shortenUrl(url);
		if (!short.url) return editReplyError(interaction, `general/shorturl:${short.error}`);

		url = short.url;
	}

	await interaction.editReply(containerMessage(createContainer().addTextDisplayComponents(createText(url))));
};
