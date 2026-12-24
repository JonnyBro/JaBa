import { formatReply, translateContext } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import { Interaction, MessageFlags } from "discord.js";

/** Without an answer the user would only see "The application did not respond" or an endless "thinking..." */
export const replyUnexpectedError = async (interaction: Interaction) => {
	if (!interaction.isRepliable()) return;

	try {
		const content = formatReply(await translateContext(interaction, "misc:UNKNOWN_ERROR"), "error");

		// After deferReply() the follow-up replaces "thinking...", after deferUpdate() it leaves the message alone
		if (interaction.deferred || interaction.replied)
			await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
		else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
	} catch (error) {
		logger.warn("Failed to tell the user about an error:", error);
	}
};
