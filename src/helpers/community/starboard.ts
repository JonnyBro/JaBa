import { getUsername, translateContext } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import { addMessageContent } from "@/helpers/messages/message-copy.js";
import { StarboardSettings } from "@/models/GuildModel.js";
import StarboardModel from "@/models/StarboardModel.js";
import { addTextWithThumbnail, containerMessage, createContainer } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	Guild,
	GuildTextBasedChannel,
	Message,
	MessageReaction,
	PartialMessage,
	PartialMessageReaction,
	PermissionFlagsBits,
	ReactionType,
	TextBasedChannel,
} from "discord.js";

const COLOR = "#FFAC33";
/** Reactions often come in bunches, they're counted together */
const SYNC_DELAY = 2000;

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const running = new Set<string>();

const getSettings = async (guildId: string) => (await useClient().getGuildSettings(guildId)).plugins.starboard;

// Some clients add the invisible variation selector to an emoji and some don't
const normalizeEmoji = (name: string) => name.replaceAll("\uFE0F", "");

const isStar = (reaction: MessageReaction | PartialMessageReaction, emoji: string) => {
	const customId = emoji.match(/:(\d+)>$/)?.[1];
	if (customId || reaction.emoji.id) return reaction.emoji.id === customId;

	return normalizeEmoji(reaction.emoji.name ?? "") === normalizeEmoji(emoji);
};

/** The copy shouldn't show members something they can't see themselves */
const canBeCopied = (source: GuildTextBasedChannel, target: GuildTextBasedChannel) => {
	if (source.type === ChannelType.PrivateThread) return false;

	const channel = source.isThread() ? source.parent : source;
	if (!channel) return false;
	if ("nsfw" in channel && channel.nsfw && !("nsfw" in target && target.nsfw)) return false;

	const { everyone } = source.guild.roles;
	const isPublic = ({ guild, id }: { guild: Guild; id: string }) =>
		!!guild.channels.cache.get(id)?.permissionsFor(everyone)?.has(PermissionFlagsBits.ViewChannel);

	return isPublic(channel) || !isPublic(target);
};

const countStars = async (message: Message, { emoji, selfStar }: StarboardSettings) => {
	const reaction = message.reactions.cache.find(r => isStar(r, emoji));
	if (!reaction || selfStar) return reaction?.count ?? 0;

	// Users come sorted by id, so this asks Discord about the author alone
	const after = String(BigInt(message.author.id) - 1n);
	const found = await Promise.all(
		[ReactionType.Normal, ReactionType.Super].map(type => reaction.users.fetch({ type, after, limit: 1 })),
	);

	return reaction.count - Number(found.some(users => users.has(message.author.id)));
};

const buildPost = async (message: Message, emoji: string, count: number) => {
	const t = (key: string, args?: Record<string, unknown>) => translateContext(message, `misc:${key}`, args);
	const sentAt = Math.floor(message.createdTimestamp / 1000);
	const title = await t("QUOTE_TITLE", { user: getUsername(message.author) });
	const container = addTextWithThumbnail(
		createContainer(COLOR),
		`### ${emoji} ${count} | ${title}\n-# ${await t("QUOTE_FOOTER")} <t:${sentAt}:f> | ${message.channel}`,
		message.author.displayAvatarURL(),
	);

	await addMessageContent(container, message);
	container.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setLabel(await t("QUOTE_JUMP"))
				.setStyle(ButtonStyle.Link)
				.setURL(message.url),
		),
	);

	return containerMessage(container);
};

const getTextChannel = (guild: Guild, id: string) => {
	const channel = guild.channels.cache.get(id);

	return channel?.isTextBased() ? channel : null;
};

export const deletePosts = async (guild: Guild, messageIds: string[]) => {
	const posts = await StarboardModel.find({ messageId: { $in: messageIds } }).lean();
	if (!posts.length) return;

	await StarboardModel.deleteMany({ messageId: { $in: messageIds } });
	for (const { postChannelId, postId } of posts)
		await getTextChannel(guild, postChannelId)
			?.messages.delete(postId)
			.catch(() => null);
};

const syncMessage = async (channel: GuildTextBasedChannel, messageId: string) => {
	const { guild } = channel;
	const settings = await getSettings(guild.id);
	if (!settings.channel) return;

	// Always a fresh copy: the cached one could be from before the bot started counting
	const message = await channel.messages.fetch({ message: messageId, force: true }).catch(() => null);
	if (!message || message.system) return;

	const post = await StarboardModel.findOne({ messageId }).lean();
	const count = await countStars(message, settings);

	if (post) {
		if (count < 1) return deletePosts(guild, [messageId]);

		// Fails when moderators have deleted the copy, it's not posted again then
		await getTextChannel(guild, post.postChannelId)
			?.messages.edit(post.postId, await buildPost(message, settings.emoji, count))
			.catch(error => logger.debug(`[Starboard] Can't update ${post.postId}:`, error));
		return;
	}

	const target = getTextChannel(guild, settings.channel);
	if (count < settings.count || !target || !canBeCopied(channel, target)) return;

	const sent = await target.send(await buildPost(message, settings.emoji, count));
	await StarboardModel.create({ guildId: guild.id, messageId, postChannelId: target.id, postId: sent.id });
};

const scheduleSync = (channel: GuildTextBasedChannel, messageId: string) => {
	if (timers.has(messageId)) return;

	const timer = setTimeout(async () => {
		timers.delete(messageId);
		if (running.has(messageId)) return scheduleSync(channel, messageId);

		running.add(messageId);
		try {
			await syncMessage(channel, messageId);
		} catch (error) {
			logger.warn(`[Starboard] Can't process ${messageId} in ${channel.guild.id}:`, error);
		} finally {
			running.delete(messageId);
		}
	}, SYNC_DELAY);
	timers.set(messageId, timer);
};

/** `count` is how many stars the message seems to have, null if it's unknown */
const handleStars = async (message: Message | PartialMessage, settings: StarboardSettings, count: number | null) => {
	const channel: TextBasedChannel = message.channel;
	if (channel.isDMBased() || channel.id === settings.channel) return;

	const isPosted = await StarboardModel.exists({ messageId: message.id });
	if (!isPosted) {
		if (count !== null && count < settings.count) return;

		const parentId = channel.isThread() ? channel.parentId : null;
		if ([channel.id, parentId].some(id => id && settings.ignoredChannels.includes(id))) return;
	}

	scheduleSync(channel, message.id);
};

export const handleStarAdd = async (
	reaction: MessageReaction | PartialMessageReaction,
	userId: string,
	authorId: string | null,
) => {
	const { message } = reaction;
	if (!message.guildId) return;

	const settings = await getSettings(message.guildId);
	if (!settings.channel || !isStar(reaction, settings.emoji)) return;
	if (!settings.selfStar && userId === authorId) return;

	await handleStars(message, settings, reaction.count);
};

/** Without a reaction it's about all reactions of the message */
export const handleStarRemove = async (
	message: Message | PartialMessage,
	reaction?: MessageReaction | PartialMessageReaction,
) => {
	if (!message.guildId) return;

	const settings = await getSettings(message.guildId);
	if (!settings.channel || (reaction && !isStar(reaction, settings.emoji))) return;

	// Fewer stars only matter to messages that are already on the board
	await handleStars(message, settings, 0);
};
