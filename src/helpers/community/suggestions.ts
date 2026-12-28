import { createT, replyError, replySuccess, serverLink, translateContext } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import SuggestionModel, { ISuggestionSchema, SUGGESTION_STATUSES, SuggestionStatus } from "@/models/SuggestionModel.js";
import { componentRouter } from "@/utils/component-router.js";
import {
	addTextWithThumbnail,
	containerMessage,
	createContainer,
	createSeparator,
	createText,
} from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonInteraction,
	ButtonStyle,
	ColorResolvable,
	Guild,
	LabelBuilder,
	MenuActionItemBuilder,
	MenuActionItemInteraction,
	MenuActionItemStyle,
	MessageFlags,
	ModalBuilder,
	OverflowMenuBuilder,
	PermissionFlagsBits,
	TextInputBuilder,
	TextInputStyle,
	ThreadAutoArchiveDuration,
} from "discord.js";
import { Types } from "mongoose";

const SUGGESTION_ID = "SUGGESTION";
const MODAL_TIMEOUT = 10 * 60_000;
const NUMBER_ATTEMPTS = 5;
const DUPLICATE_KEY = 11000;

export const MIN_SUGGESTION = 10;
export const MAX_SUGGESTION = 2000;
export const MAX_RESPONSE = 1000;

const STATUSES: Record<SuggestionStatus, { emoji: string; color?: ColorResolvable }> = {
	open: { emoji: "🗳️" },
	considered: { emoji: "🤔", color: "#F0A020" },
	approved: { emoji: "✅", color: "#57F287" },
	denied: { emoji: "❌", color: "#ED4245" },
	done: { emoji: "🎉", color: "#5865F2" },
};
const VOTING: SuggestionStatus[] = ["open", "considered"];

type Suggestion = Pick<ISuggestionSchema, Exclude<keyof ISuggestionSchema, "createdAt">>;

const getSettings = async (guildId: string) => (await useClient().getGuildSettings(guildId)).plugins.suggestions;

export const countVotes = ({ votes }: Pick<Suggestion, "votes">) => {
	const values = Object.values(votes);
	const up = values.filter(Boolean).length;

	return { up, down: values.length - up };
};

const statusLabel = async (suggestion: Suggestion, status = suggestion.status) =>
	`${STATUSES[status].emoji} ${await translateContext(suggestion.guildId, `general/suggest:STATUS:${status}`)}`;

const responseText = async (suggestion: Suggestion) => {
	const t = createT(suggestion.guildId, "general/suggest");
	return `**${await t("RESPONSE", { user: `<@${suggestion.respondedBy}>` })}**\n${suggestion.response}`;
};

const renderSuggestion = async (suggestion: Suggestion) => {
	const { up, down } = countVotes(suggestion);
	const t = createT(suggestion.guildId, "general/suggest");
	const byline = await t("AUTHOR", { user: `<@${suggestion.authorId}>` });
	const canVote = VOTING.includes(suggestion.status);
	const id = `${SUGGESTION_ID}:${suggestion._id.toString()}`;
	const author = await useClient()
		.users.fetch(suggestion.authorId)
		.catch(() => null);

	const container = addTextWithThumbnail(
		createContainer(STATUSES[suggestion.status].color),
		[
			`### 💡 ${await t("TITLE", { number: suggestion.number })}`,
			`-# ${byline} | ${await statusLabel(suggestion)}`,
		].join("\n"),
		author?.displayAvatarURL(),
	).addTextDisplayComponents(createText(suggestion.text));

	if (suggestion.response)
		container
			.addSeparatorComponents(createSeparator())
			.addTextDisplayComponents(createText(await responseText(suggestion)));

	const vote = (action: string, emoji: string, count: number) =>
		new ButtonBuilder()
			.setCustomId(`${id}:${action}`)
			.setEmoji(emoji)
			.setLabel(String(count))
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(!canVote);

	const statusItems = await Promise.all(
		SUGGESTION_STATUSES.map(async status =>
			new MenuActionItemBuilder()
				.setCustomId(`${id}:${status}`)
				.setEmoji({ name: STATUSES[status].emoji })
				.setLabel(await t(`STATUS:${status}`)),
		),
	);
	const deleteItem = new MenuActionItemBuilder()
		.setCustomId(`${id}:delete`)
		.setEmoji({ name: "🗑️" })
		.setLabel(await t("DELETE"))
		.setStyle(MenuActionItemStyle.Danger);
	const staffLabel = await t("MENU_STATUS");

	container.addSeparatorComponents(createSeparator()).addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>().addComponents(
			vote("up", "👍", up),
			vote("down", "👎", down),
			new OverflowMenuBuilder().addGroups(
				group => group.setLabel(staffLabel).addComponents(statusItems),
				group => group.addComponents(deleteItem),
			),
		),
	);

	return containerMessage(container);
};

const getChannel = (guild: Guild, channelId: string) => {
	const channel = guild.channels.cache.get(channelId);

	return channel?.isTextBased() && "threads" in channel ? channel : null;
};

export const suggestionUrl = ({ guildId, channelId, messageId }: Suggestion) =>
	messageId ? `https://discord.com/channels/${guildId}/${channelId}/${messageId}` : null;

const saveSuggestion = async (input: Pick<Suggestion, "guildId" | "channelId" | "authorId" | "text">) => {
	for (let attempt = 1; ; attempt++) {
		const last = await SuggestionModel.findOne({ guildId: input.guildId }, { number: 1 })
			.sort({ number: -1 })
			.lean();

		try {
			return await SuggestionModel.create({ ...input, number: (last?.number ?? 0) + 1 });
		} catch (error) {
			// Someone else could take the number at the same moment
			if ((error as { code?: number }).code !== DUPLICATE_KEY || attempt === NUMBER_ATTEMPTS) throw error;
		}
	}
};

/** What stops the member from suggesting right now, as a locale key with arguments */
export const getSuggestionBlock = async (
	guild: Guild,
	userId: string,
): Promise<[key: string, args?: Record<string, unknown>] | null> => {
	const { channel, cooldown } = await getSettings(guild.id);
	if (!channel || !getChannel(guild, channel)) return ["general/suggest:OFF"];
	if (!cooldown) return null;

	const last = await SuggestionModel.findOne({ guildId: guild.id, authorId: userId }, { createdAt: 1 })
		.sort({ createdAt: -1 })
		.lean();
	const nextAt = last ? last.createdAt.getTime() + cooldown * 60_000 : 0;

	return nextAt > Date.now() ? ["general/suggest:COOLDOWN", { time: `<t:${Math.ceil(nextAt / 1000)}:R>` }] : null;
};

/** Returns the link to the message, throws when it can't be posted */
export const createSuggestion = async (guild: Guild, authorId: string, text: string) => {
	const settings = await getSettings(guild.id);
	const channel = settings.channel && getChannel(guild, settings.channel);
	if (!channel) throw new Error("No suggestion channel");

	const suggestion = await saveSuggestion({ guildId: guild.id, channelId: channel.id, authorId, text });

	const t = createT(suggestion.guildId, "general/suggest");
	try {
		const message = await channel.send(await renderSuggestion(suggestion));
		await SuggestionModel.updateOne({ _id: suggestion._id }, { messageId: message.id });

		if (settings.threads)
			await message
				.startThread({
					name: await t("TITLE", { number: suggestion.number }),
					autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
				})
				.catch(error => logger.warn(`[Suggestions] Can't start a thread in ${guild.id}:`, error.message));

		return message.url;
	} catch (error) {
		await SuggestionModel.deleteOne({ _id: suggestion._id });
		throw error;
	}
};

const notifyAuthor = async (guild: Guild, suggestion: Suggestion) => {
	const status = await statusLabel(suggestion);
	const t = createT(suggestion.guildId, "general/suggest");
	const text = await t("DM", { number: suggestion.number, guild: serverLink(guild), status });
	const lines = [text, suggestion.response && (await responseText(suggestion)), suggestionUrl(suggestion)];
	const container = createContainer(STATUSES[suggestion.status].color).addTextDisplayComponents(
		createText(lines.filter(Boolean).join("\n\n")),
	);

	// Members can have their DMs closed
	await guild.client.users.send(suggestion.authorId, containerMessage(container)).catch(() => null);
};

export const answerSuggestion = async (
	guild: Guild,
	id: Types.ObjectId,
	{ status, response, userId }: { status: SuggestionStatus; response: string | null; userId: string },
) => {
	const before = await SuggestionModel.findOneAndUpdate(
		{ _id: id, guildId: guild.id },
		{ status, response, respondedBy: response ? userId : null },
	).lean();
	const suggestion = before && (await SuggestionModel.findById(id).lean());
	if (!suggestion) return null;

	if (suggestion.messageId)
		await getChannel(guild, suggestion.channelId)
			?.messages.edit(suggestion.messageId, await renderSuggestion(suggestion))
			.catch(error => logger.warn(`[Suggestions] Can't edit ${suggestion.messageId}:`, error.message));

	const isNew = before.status !== status || (response && before.response !== response);
	if (isNew && userId !== suggestion.authorId && (await getSettings(guild.id)).dm)
		await notifyAuthor(guild, suggestion);

	return suggestion;
};

export const deleteSuggestion = async (guild: Guild, { _id, channelId, messageId }: Suggestion) => {
	await SuggestionModel.deleteOne({ _id });

	const channel = getChannel(guild, channelId);
	if (!channel || !messageId) return;

	await channel.messages.delete(messageId).catch(() => null);
	// A thread has the same id as the message it was started from
	const thread = await channel.threads.fetch(messageId).catch(() => null);
	await thread?.delete().catch(() => null);
};

/** For messages deleted in Discord */
export const forgetSuggestions = async (messageIds: string[]) => {
	await SuggestionModel.deleteMany({ messageId: { $in: messageIds } });
};

type Click = ButtonInteraction<"cached"> | MenuActionItemInteraction<"cached">;

const vote = async (interaction: Click, suggestion: Suggestion, inFavor: boolean) => {
	const path = `votes.${interaction.user.id}`;
	const isSame = suggestion.votes[interaction.user.id] === inFavor;

	const updated = await SuggestionModel.findOneAndUpdate(
		{ _id: suggestion._id, status: { $in: VOTING } },
		isSame ? { $unset: { [path]: "" } } : { $set: { [path]: inFavor } },
		{ returnDocument: "after" },
	).lean();
	if (!updated) return replyError(interaction, "general/suggest:CLOSED", null, { ephemeral: true });

	await interaction.update(await renderSuggestion(updated));
};

const askResponse = async (interaction: Click, suggestion: Suggestion, status: SuggestionStatus) => {
	const modalId = `${SUGGESTION_ID}_MODAL:${interaction.id}`;
	const input = new TextInputBuilder()
		.setCustomId("response")
		.setStyle(TextInputStyle.Paragraph)
		.setMaxLength(MAX_RESPONSE)
		.setRequired(false);
	if (suggestion.response) input.setValue(suggestion.response);

	const t = createT(suggestion.guildId, "general/suggest");
	await interaction.showModal(
		new ModalBuilder()
			.setCustomId(modalId)
			.setTitle(await t(`STATUS:${status}`))
			.addLabelComponents(new LabelBuilder().setLabel(await t("RESPONSE_LABEL")).setTextInputComponent(input)),
	);

	const submitted = await interaction
		.awaitModalSubmit({ time: MODAL_TIMEOUT, filter: i => i.customId === modalId })
		.catch(() => null);
	if (!submitted) return;

	await submitted.deferUpdate();
	await answerSuggestion(interaction.guild, suggestion._id, {
		status,
		response: submitted.fields.getTextInputValue("response").trim() || null,
		userId: interaction.user.id,
	});
};

const handleClick = async (interaction: Click) => {
	const [, id, action] = interaction.customId.split(":");
	const suggestion = Types.ObjectId.isValid(id) ? await SuggestionModel.findById(id).lean() : null;
	if (!suggestion) return replyError(interaction, "general/suggest:NOT_FOUND", null, { ephemeral: true });

	if (action === "up" || action === "down") return vote(interaction, suggestion, action === "up");

	const canManage = interaction.member.permissions.has(PermissionFlagsBits.ManageGuild);

	if (action === "delete") {
		const isOwn = interaction.user.id === suggestion.authorId && suggestion.status === "open";
		if (!canManage && !isOwn)
			return replyError(interaction, "general/suggest:CANT_DELETE", null, { ephemeral: true });

		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		await deleteSuggestion(interaction.guild, suggestion);
		return replySuccess(
			interaction,
			"general/suggest:DELETED",
			{ number: suggestion.number },
			{ prefixEmoji: "success", edit: true },
		);
	}

	const status = SUGGESTION_STATUSES.find(name => name === action);
	if (!status) return;
	if (!canManage) return replyError(interaction, "general/suggest:ONLY_STAFF", null, { ephemeral: true });

	await askResponse(interaction, suggestion, status);
};

componentRouter.register(SUGGESTION_ID, async interaction => {
	if (!interaction.isButton() && !interaction.isMenuActionItem()) return;
	if (interaction.inCachedGuild()) await handleClick(interaction);
});
