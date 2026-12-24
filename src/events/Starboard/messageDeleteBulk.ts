import { deletePosts } from "@/helpers/community/starboard.js";
import { GuildTextBasedChannel, Message, PartialMessage, ReadonlyCollection, Snowflake } from "discord.js";

export const data = {
	name: "messageDeleteBulk",
	once: false,
};

export async function run(
	messages: ReadonlyCollection<Snowflake, Message | PartialMessage>,
	channel: GuildTextBasedChannel,
) {
	await deletePosts(channel.guild, [...messages.keys()]);
}
