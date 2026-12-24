import { getUsername, replyError, translateContext } from "@/helpers/functions.js";
import { addXp, handleLevelUp, rollXp } from "@/helpers/community/levels.js";
import logger from "@/helpers/logger.js";
import { addMessageContent } from "@/helpers/messages/message-copy.js";
import { recordActivity } from "@/services/activity-stats/index.js";
import { componentRouter } from "@/utils/component-router.js";
import { addTextWithThumbnail, containerMessage, createContainer } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	GuildTextBasedChannel,
	Message,
	PermissionFlagsBits,
} from "discord.js";

const client = useClient();
const XP_COOLDOWN_PRUNE_SIZE = 1000;
const xpCooldown = new Map<string, number>();
const QUOTE_REGEXP = /discord\.com\/channels\/(?<guildId>\d+)\/(?<channelId>\d+)\/(?<messageId>\d+)/g;
const DELETE_BUTTON_ID = "QUOTE_DELETE";

export const data = {
	name: "messageCreate",
	once: false,
};

export async function run(message: Message) {
	if (message.author.bot) return;
	if (!message.guild) return;

	if (!message.system) {
		const { channel } = message;
		recordActivity(message.guild.id, "message", channel.isThread() ? channel.parentId : channel.id);
	}

	if (message.content.match(QUOTE_REGEXP)) await handleLinkQuote(message);
	if (message.content.length > 3) await updateXp(message as Message<true>);

	return;
}

componentRouter.register(DELETE_BUTTON_ID, async interaction => {
	if (!interaction.isButton()) return;

	const [, ownerId] = interaction.customId.split(":");
	const isModerator = interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages);
	if (interaction.user.id !== ownerId && !isModerator) {
		await replyError(interaction, "misc:CANT_YOU", null, { ephemeral: true });
		return;
	}

	await interaction.deferUpdate();
	if (interaction.message.deletable) await interaction.message.delete();
});

/** Whether the user could open the channel and read it themselves */
const canRead = async (channel: GuildTextBasedChannel, userId: string) => {
	const member = await channel.guild.members.fetch(userId).catch(() => null);
	const permissions = member && channel.permissionsFor(member);
	if (!permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory])) return false;
	if (channel.isVoiceBased() && !permissions.has(PermissionFlagsBits.Connect)) return false;

	// permissionsFor() of a thread only looks at the parent channel
	if (channel.isThread() && channel.type === ChannelType.PrivateThread)
		return (
			permissions.has(PermissionFlagsBits.ManageThreads) ||
			!!(await channel.members.fetch(userId).catch(() => null))
		);

	return true;
};

const handleLinkQuote = async (message: Message) => {
	const matches = [...message.content.matchAll(QUOTE_REGEXP)];
	if (!matches.length) return;

	const { guildId, channelId, messageId } = matches[0].groups || {};
	if (!guildId || !channelId || !messageId) return;

	try {
		const guild = client.guilds.cache.get(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
		if (!guild) return;

		const channel =
			(guild.channels.cache.get(channelId) as GuildTextBasedChannel) ||
			((await guild.channels.fetch(channelId).catch(() => null)) as GuildTextBasedChannel);
		if (!channel?.isTextBased() || !(await canRead(channel, message.author.id))) return;

		const msg = await channel.messages.fetch(messageId).catch(() => null);
		if (!msg) return;

		const sentAt = Math.floor(msg.createdTimestamp / 1000);
		const title = await translateContext(message, "misc:QUOTE_TITLE", { user: getUsername(msg.author) });
		const sent = await translateContext(message, "misc:QUOTE_FOOTER");
		const header = `### ${title}\n-# ${sent} <t:${sentAt}:f> | ${msg.channel}`;

		const container = addTextWithThumbnail(createContainer(), header, msg.author.displayAvatarURL());

		await addMessageContent(container, msg, message);

		container.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setLabel(await translateContext(message, "misc:QUOTE_JUMP"))
					.setStyle(ButtonStyle.Link)
					.setURL(msg.url),
				new ButtonBuilder()
					.setCustomId(`${DELETE_BUTTON_ID}:${message.author.id}`)
					.setEmoji("🗑️")
					.setStyle(ButtonStyle.Danger),
			),
		);

		await message.reply({ ...containerMessage(container), allowedMentions: { parse: [], repliedUser: false } });
	} catch (e) {
		if (e instanceof Error)
			if (e.message.toLowerCase().includes("missing access"))
				logger.error("Bot lacks permissions to access the message/channel");
			else if (e.message.toLowerCase().includes("unknown message"))
				logger.error("Message was deleted or not found");
			else logger.error(`Unexpected error: ${e.message}`);
	}
};

const updateXp = async (message: Message<true>) => {
	const key = `${message.guildId}:${message.author.id}`;
	const now = Date.now();

	if ((xpCooldown.get(key) ?? 0) > now) return;

	try {
		const { xp } = (await client.getGuildSettings(message.guildId)).plugins.levels;
		const won = rollXp(message, xp);
		if (!won) return;

		// Another message of the same member could have got here first
		if ((xpCooldown.get(key) ?? 0) > now) return;

		xpCooldown.set(key, now + xp.cooldown * 1000);

		if (xpCooldown.size > XP_COOLDOWN_PRUNE_SIZE)
			for (const [id, until] of xpCooldown) if (until <= now) xpCooldown.delete(id);

		const { ref, reached } = await addXp(message.guildId, message.author.id, won);
		if (!reached.length) return;

		const member = message.member ?? (await message.guild.members.fetch(message.author.id));
		for (const level of reached) await handleLevelUp(member, ref, level, message);
	} catch (error) {
		logger.error(`Failed to update XP for ${message.author.id}: ${error}`);
		xpCooldown.delete(key);
	}
};
