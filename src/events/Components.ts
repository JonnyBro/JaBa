import checkRestrictions from "@/handlers/command-handler/validations/restrictions.js";
import { replyUnexpectedError } from "@/helpers/interaction-error.js";
import logger from "@/helpers/logger.js";
import { componentRouter } from "@/utils/component-router.js";
import useClient from "@/utils/use-client.js";
import { Interaction } from "discord.js";

export const data = {
	name: "interactionCreate",
	once: false,
};

export async function run(interaction: Interaction) {
	try {
		// Buttons without a handler here belong to commands that wait for them on their own
		const handler = componentRouter.find(interaction);
		if (!handler || (await checkRestrictions({ interaction, client: useClient() }))) return;

		await handler(interaction);
	} catch (error) {
		const id = interaction.isMessageComponent() ? interaction.customId : interaction.id;

		logger.error(`Component "${id}" failed:`, error);
		await replyUnexpectedError(interaction);
	}
}
