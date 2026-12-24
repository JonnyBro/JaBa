import { handleAutoModAction } from "@/helpers/moderation/automod.js";
import logger from "@/helpers/logger.js";
import { AutoModerationActionExecution } from "discord.js";

export const data = {
	name: "autoModerationActionExecution",
	once: false,
};

export async function run(execution: AutoModerationActionExecution) {
	await handleAutoModAction(execution).catch(error =>
		logger.warn(`[AutoMod] Can't handle a trigger in ${execution.guild.id}:`, error),
	);
}
