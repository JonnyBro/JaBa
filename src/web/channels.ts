import { Guild, PermissionResolvable, PermissionsBitField } from "discord.js";

export const getSendableChannel = (guild: Guild, channelId: unknown, extra: PermissionResolvable[] = []) => {
	const channel = typeof channelId === "string" ? guild.channels.cache.get(channelId) : null;
	if (!channel?.isTextBased() || !channel.isSendable() || !guild.members.me) return null;

	const required = [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, ...extra];

	// Without Connect Discord also hides the chat of a voice channel
	if (channel.isVoiceBased()) required.push(PermissionsBitField.Flags.Connect);

	return channel.permissionsFor(guild.members.me).has(required) ? channel : null;
};
