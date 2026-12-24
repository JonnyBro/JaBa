import { handleStarRemove } from "@/helpers/community/starboard.js";
import { MessageReaction, PartialMessageReaction } from "discord.js";

export const data = {
	name: "messageReactionRemove",
	once: false,
};

export async function run(reaction: MessageReaction | PartialMessageReaction) {
	await handleStarRemove(reaction.message, reaction);
}
