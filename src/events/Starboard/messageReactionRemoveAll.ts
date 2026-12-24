import { handleStarRemove } from "@/helpers/starboard.js";
import { Message, PartialMessage } from "discord.js";

export const data = {
	name: "messageReactionRemoveAll",
	once: false,
};

export async function run(message: Message | PartialMessage) {
	await handleStarRemove(message);
}
