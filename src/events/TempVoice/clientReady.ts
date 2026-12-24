import { handleCreatorJoin } from "@/helpers/voice/temp-voice-panel.js";
import { deleteIfEmpty } from "@/helpers/voice/temp-voice.js";
import GuildModel from "@/models/GuildModel.js";
import TempVoiceModel from "@/models/TempVoiceModel.js";
import { ExtendedClient } from "@/structures/client.js";
import { ChannelType } from "discord.js";

export const data = {
	name: "clientReady",
	once: true,
};

/** Catches up with everyone who came and left while the bot was offline */
export async function run(client: ExtendedClient) {
	for (const { guildId, channelId } of await TempVoiceModel.find().lean()) {
		const guild = client.guilds.cache.get(guildId);
		// During a Discord outage the server is known, but its channels aren't
		if (guild && !guild.available) continue;

		const channel = guild?.channels.cache.get(channelId);
		if (channel?.type === ChannelType.GuildVoice) await deleteIfEmpty(channel);
		else await TempVoiceModel.deleteOne({ channelId });
	}

	const guilds = await GuildModel.find({ "plugins.tempVoice.channels.0": { $exists: true } }).lean();
	for (const { id, plugins } of guilds)
		for (const channelId of plugins.tempVoice.channels) {
			const channel = client.guilds.cache.get(id)?.channels.cache.get(channelId);
			if (channel?.type !== ChannelType.GuildVoice) continue;

			for (const member of channel.members.values()) await handleCreatorJoin(member, channel);
		}
}
