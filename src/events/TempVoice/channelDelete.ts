import { forgetRenames } from "@/helpers/voice/temp-voice-panel.js";
import TempVoiceModel from "@/models/TempVoiceModel.js";
import { ChannelType, DMChannel, GuildChannel } from "discord.js";

export const data = {
	name: "channelDelete",
	once: false,
};

export async function run(channel: DMChannel | GuildChannel) {
	if (channel.type !== ChannelType.GuildVoice) return;

	forgetRenames(channel.id);
	await TempVoiceModel.deleteOne({ channelId: channel.id });
}
