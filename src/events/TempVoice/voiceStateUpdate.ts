import { handleCreatorJoin } from "@/helpers/voice/temp-voice-panel.js";
import { deleteIfEmpty, getTempVoiceSettings } from "@/helpers/voice/temp-voice.js";
import { ChannelType, VoiceState } from "discord.js";

export const data = {
	name: "voiceStateUpdate",
	once: false,
};

export async function run(oldState: VoiceState, newState: VoiceState) {
	// Muting, streaming and so on
	if (oldState.channelId === newState.channelId) return;

	if (oldState.channel?.type === ChannelType.GuildVoice) await deleteIfEmpty(oldState.channel);

	const { channel, member } = newState;
	if (!member || channel?.type !== ChannelType.GuildVoice) return;

	const { channels } = await getTempVoiceSettings(newState.guild.id);
	if (channels.includes(channel.id)) await handleCreatorJoin(member, channel);
}
