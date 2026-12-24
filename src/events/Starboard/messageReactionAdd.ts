import { handleStarAdd } from "@/helpers/community/starboard.js";
import { MessageReaction, MessageReactionAddEventDetails, PartialMessageReaction, PartialUser, User } from "discord.js";

export const data = {
	name: "messageReactionAdd",
	once: false,
};

export async function run(
	reaction: MessageReaction | PartialMessageReaction,
	user: User | PartialUser,
	details: MessageReactionAddEventDetails,
) {
	await handleStarAdd(reaction, user.id, details.messageAuthorId);
}
