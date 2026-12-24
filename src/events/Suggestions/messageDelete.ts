import { forgetSuggestions } from "@/helpers/community/suggestions.js";
import { Message, PartialMessage } from "discord.js";

export const data = {
	name: "messageDelete",
	once: false,
};

export async function run(message: Message | PartialMessage) {
	if (message.guild) await forgetSuggestions([message.id]);
}
