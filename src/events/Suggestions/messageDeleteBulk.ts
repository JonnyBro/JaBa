import { forgetSuggestions } from "@/helpers/suggestions.js";
import { Message, PartialMessage, ReadonlyCollection, Snowflake } from "discord.js";

export const data = {
	name: "messageDeleteBulk",
	once: false,
};

export async function run(messages: ReadonlyCollection<Snowflake, Message | PartialMessage>) {
	await forgetSuggestions([...messages.keys()]);
}
