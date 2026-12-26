import { ExtendedClient } from "@/structures/client.js";
import { GatewayIntentBits, MessageMentionOptions, Partials, PermissionsBitField } from "discord.js";
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";

export const IS_PROD = process.env.NODE_ENV === "production";

export const PROJECT_ROOT = path.join(import.meta.dirname, "..");
export const CLIENT_INTENTS = [
	GatewayIntentBits.Guilds,
	GatewayIntentBits.GuildMembers,
	GatewayIntentBits.GuildModeration,
	GatewayIntentBits.AutoModerationConfiguration,
	GatewayIntentBits.AutoModerationExecution,
	GatewayIntentBits.GuildInvites,
	GatewayIntentBits.GuildVoiceStates,
	GatewayIntentBits.GuildMessages,
	GatewayIntentBits.GuildMessageReactions,
	GatewayIntentBits.MessageContent,
];
export const CLIENT_PARTIALS: Array<Partials> = [
	Partials.GuildMember,
	Partials.Message,
	Partials.Reaction,
	Partials.User,
];

export const BOT_PERMISSIONS = [
	PermissionsBitField.Flags.ViewChannel,
	PermissionsBitField.Flags.SendMessages,
	PermissionsBitField.Flags.SendMessagesInThreads,
	PermissionsBitField.Flags.EmbedLinks,
	PermissionsBitField.Flags.AttachFiles,
	PermissionsBitField.Flags.ReadMessageHistory,
	PermissionsBitField.Flags.AddReactions,
	PermissionsBitField.Flags.UseExternalEmojis,
	PermissionsBitField.Flags.MentionEveryone,
	PermissionsBitField.Flags.ManageMessages,
	PermissionsBitField.Flags.CreatePublicThreads,
	PermissionsBitField.Flags.CreatePrivateThreads,
	PermissionsBitField.Flags.ManageThreads,
	PermissionsBitField.Flags.ManageRoles,
	PermissionsBitField.Flags.CreateGuildExpressions,
	PermissionsBitField.Flags.ManageGuildExpressions,
	PermissionsBitField.Flags.ManageGuild,
	PermissionsBitField.Flags.ManageChannels,
	PermissionsBitField.Flags.Connect,
	PermissionsBitField.Flags.Speak,
	PermissionsBitField.Flags.MoveMembers,
	PermissionsBitField.Flags.SetVoiceChannelStatus,
	PermissionsBitField.Flags.KickMembers,
	PermissionsBitField.Flags.BanMembers,
	PermissionsBitField.Flags.ModerateMembers,
	PermissionsBitField.Flags.ViewAuditLog,
];
// Messages can have text from users in them, like a track title with @everyone
export const CLIENT_ALLOWED_MENTIONS: MessageMentionOptions = {
	parse: ["users"],
};
export const SUPER_CONTEXT = new AsyncLocalStorage<ExtendedClient>();
