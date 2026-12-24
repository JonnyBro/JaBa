import { deletePosts } from "@/helpers/community/starboard.js";
import { Message, PartialMessage } from "discord.js";

export const data = {
	name: "messageDelete",
	once: false,
};

export async function run(message: Message | PartialMessage) {
	if (message.guild) await deletePosts(message.guild, [message.id]);
}
