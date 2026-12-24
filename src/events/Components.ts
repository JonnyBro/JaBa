import { replyUnexpectedError } from "@/helpers/interaction-error.js";
import logger from "@/helpers/logger.js";
import { componentRouter } from "@/utils/component-router.js";
import { Interaction } from "discord.js";

export const data = {
	name: "interactionCreate",
	once: false,
};

export async function run(interaction: Interaction) {
	try {
		await componentRouter.handle(interaction);
	} catch (error) {
		const id = interaction.isMessageComponent() ? interaction.customId : interaction.id;

		logger.error(`Component "${id}" failed:`, error);
		await replyUnexpectedError(interaction);
	}
}
