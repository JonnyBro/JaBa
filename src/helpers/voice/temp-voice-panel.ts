import { replyError, translateContext } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import {
	canBeInvited,
	changeAccess,
	createTempChannel,
	MAX_CHANNEL_NAME,
	MAX_USER_LIMIT,
} from "@/helpers/voice/temp-voice.js";
import TempVoiceModel, { ITempVoiceSchema } from "@/models/TempVoiceModel.js";
import { componentRouter } from "@/utils/component-router.js";
import { containerMessage, createContainer, createSeparator, createText } from "@/utils/create-container.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonInteraction,
	ButtonStyle,
	ChannelType,
	GuildMember,
	MenuActionItemBuilder,
	MenuActionItemInteraction,
	MenuActionItemStyle,
	MessageFlags,
	ModalBuilder,
	OverflowMenuBuilder,
	PermissionFlagsBits,
	TextInputBuilder,
	TextInputStyle,
	UserSelectMenuBuilder,
	UserSelectMenuInteraction,
	VoiceChannel,
} from "discord.js";

const PANEL_ID = "TEMP_VOICE";
const MODAL_TIMEOUT = 5 * 60_000;
const MAX_PICKED = 5;
const MAX_LISTED = 50;
/** Kilobits, the highest one depends on the server's boosts */
const MIN_BITRATE = 8;

// Discord allows 2 renames per 10 minutes, a third one would just hang until the time is up
const RENAME_LIMIT = 2;
const RENAME_WINDOW = 10 * 60_000;
const renames = new Map<string, number[]>();

const PICKERS = ["invite", "kick", "transfer"] as const;
type Picker = (typeof PICKERS)[number];

type PanelClick = ButtonInteraction<"cached"> | MenuActionItemInteraction<"cached">;

const mention = (id: string) => `<@${id}>`;

const buildPanel = async (guildId: string, record: ITempVoiceSchema) => {
	const t = (key: string, args?: Record<string, unknown>) => translateContext(guildId, `tempvoice:${key}`, args);
	const button = async (action: string, emoji: string, label: string, style = ButtonStyle.Secondary) =>
		new ButtonBuilder()
			.setCustomId(`${PANEL_ID}:${action}`)
			.setEmoji(emoji)
			.setLabel(await t(label))
			.setStyle(style);
	const menuItem = async (action: string, emoji: string, label: string) =>
		new MenuActionItemBuilder()
			.setCustomId(`${PANEL_ID}:${action}`)
			.setEmoji({ name: emoji })
			.setLabel(await t(label));

	const menuItems = [
		await menuItem("transfer", "👑", "BUTTON_TRANSFER"),
		(await menuItem("claim", "🙋", "BUTTON_CLAIM")).setDescription(await t("CLAIM_HINT")),
		(await menuItem("kick", "🚪", "BUTTON_KICK")).setStyle(MenuActionItemStyle.Danger),
	];

	const lines = [
		`### 🔊 ${await t("TITLE")}`,
		await t("OWNER", { user: mention(record.ownerId) }),
		record.locked ? `🔒 ${await t("STATE_LOCKED")}` : `🔓 ${await t("STATE_UNLOCKED")}`,
		record.hidden && `🙈 ${await t("STATE_HIDDEN")}`,
		record.allowed.length && (await t("INVITED", { users: record.allowed.map(mention).join(", ") })),
		record.blocked.length && (await t("BLOCKED", { users: record.blocked.map(mention).join(", ") })),
		`-# ${await t("HINT")}`,
	];

	const container = createContainer()
		.addTextDisplayComponents(createText(lines.filter(Boolean).join("\n")))
		.addSeparatorComponents(createSeparator())
		.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>().addComponents(
				await button("edit", "✏️", "BUTTON_EDIT"),
				await button("lock", record.locked ? "🔓" : "🔒", record.locked ? "BUTTON_UNLOCK" : "BUTTON_LOCK"),
				await button("hide", record.hidden ? "👀" : "🙈", record.hidden ? "BUTTON_SHOW" : "BUTTON_HIDE"),
				await button("invite", "👋", "BUTTON_INVITE"),
				new OverflowMenuBuilder().addGroups(group => group.addComponents(menuItems)),
			),
		);

	return containerMessage(container);
};

const refreshPanel = async (channel: VoiceChannel, record: ITempVoiceSchema) => {
	if (record.messageId)
		await channel.messages
			.edit(record.messageId, await buildPanel(channel.guild.id, record))
			// The owner could delete the panel
			.catch(() => null);
};

const creating = new Set<string>();

export const handleCreatorJoin = async (member: GuildMember, hub: VoiceChannel) => {
	if (member.user.bot || creating.has(member.id)) return;
	creating.add(member.id);

	try {
		const created = await createTempChannel(member, hub);
		if (!created) return;

		const { channel, record } = created;
		const message = await channel.send(await buildPanel(channel.guild.id, record));
		await TempVoiceModel.updateOne({ channelId: channel.id }, { messageId: message.id });
	} catch (error) {
		logger.warn(`[TempVoice] Can't set up a channel in ${member.guild.id}:`, error);
	} finally {
		creating.delete(member.id);
	}
};

export const forgetRenames = (channelId: string) => renames.delete(channelId);

type Context = { channel: VoiceChannel; record: ITempVoiceSchema };

const editChannel = async (interaction: PanelClick, { channel }: Context) => {
	const t = (key: string, args?: Record<string, unknown>) => translateContext(interaction, `tempvoice:${key}`, args);
	const maxBitrate = interaction.guild.maximumBitrate / 1000;
	const modalId = `${PANEL_ID}_MODAL:${interaction.id}`;

	const nameInput = new TextInputBuilder()
		.setCustomId("name")
		.setLabel(await t("MODAL_NAME"))
		.setStyle(TextInputStyle.Short)
		.setMaxLength(MAX_CHANNEL_NAME)
		.setValue(channel.name)
		.setRequired(true);
	const limitInput = new TextInputBuilder()
		.setCustomId("limit")
		.setLabel(await t("MODAL_LIMIT"))
		.setStyle(TextInputStyle.Short)
		.setMaxLength(2)
		.setValue(String(channel.userLimit))
		.setRequired(true);
	const bitrateInput = new TextInputBuilder()
		.setCustomId("bitrate")
		.setLabel(await t("MODAL_BITRATE", { min: MIN_BITRATE, max: maxBitrate }))
		.setStyle(TextInputStyle.Short)
		.setMaxLength(3)
		.setValue(String(Math.round(channel.bitrate / 1000)))
		.setRequired(true);

	await interaction.showModal(
		new ModalBuilder()
			.setCustomId(modalId)
			.setTitle(await t("MODAL_TITLE"))
			.addComponents(
				new ActionRowBuilder<TextInputBuilder>().addComponents(nameInput),
				new ActionRowBuilder<TextInputBuilder>().addComponents(limitInput),
				new ActionRowBuilder<TextInputBuilder>().addComponents(bitrateInput),
			),
	);

	const submitted = await interaction
		.awaitModalSubmit({ time: MODAL_TIMEOUT, filter: i => i.customId === modalId })
		.catch(() => null);
	if (!submitted) return;

	await submitted.deferReply({ flags: MessageFlags.Ephemeral });
	const reply = async (key: string, args?: Record<string, unknown>) =>
		void (await submitted.editReply({ content: await translateContext(interaction, key, args) }));

	const name = submitted.fields.getTextInputValue("name").trim();
	const limit = Number(submitted.fields.getTextInputValue("limit"));
	if (!name) return reply("tempvoice:BAD_NAME");
	if (!Number.isInteger(limit) || limit < 0 || limit > MAX_USER_LIMIT)
		return reply("tempvoice:BAD_LIMIT", { max: MAX_USER_LIMIT });

	const bitrate = Number(submitted.fields.getTextInputValue("bitrate"));
	if (!Number.isInteger(bitrate) || bitrate < MIN_BITRATE || bitrate > maxBitrate)
		return reply("tempvoice:BAD_BITRATE", { min: MIN_BITRATE, max: maxBitrate });

	try {
		if (limit !== channel.userLimit) await channel.setUserLimit(limit);
		if (bitrate !== Math.round(channel.bitrate / 1000)) await channel.setBitrate(bitrate * 1000);

		if (name !== channel.name) {
			const recent = (renames.get(channel.id) ?? []).filter(time => time > Date.now() - RENAME_WINDOW);
			if (recent.length >= RENAME_LIMIT)
				return reply("tempvoice:RENAME_LIMIT", { time: Math.ceil((recent[0] + RENAME_WINDOW) / 1000) });

			renames.set(channel.id, [...recent, Date.now()]);
			await channel.setName(name);
		}
	} catch (error) {
		logger.debug(`[TempVoice] Can't edit ${channel.id}:`, error);
		return reply("tempvoice:FAILED");
	}

	await reply("tempvoice:SAVED");
};

const toggle = async (interaction: PanelClick, { channel, record }: Context, key: "locked" | "hidden") => {
	await interaction.deferUpdate();

	const updated = await changeAccess(channel, record, { [key]: !record[key] });
	await interaction.editReply(await buildPanel(channel.guild.id, updated));
};

const showPicker = async (interaction: PanelClick, picker: Picker) => {
	await interaction.reply({
		content: await translateContext(interaction, `tempvoice:PICK_${picker.toUpperCase()}`),
		components: [
			new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
				new UserSelectMenuBuilder()
					.setCustomId(`${PANEL_ID}:${picker}`)
					.setMinValues(1)
					.setMaxValues(picker === "transfer" ? 1 : MAX_PICKED),
			),
		],
		flags: MessageFlags.Ephemeral,
	});
};

const canPick = (member: GuildMember, picker: Picker, { channel, record }: Context) => {
	if (member.user.bot || member.id === record.ownerId) return false;
	if (picker === "invite") return canBeInvited(member, record.hubId);
	if (picker === "transfer") return member.voice.channelId === channel.id;

	return !member.permissions.any([PermissionFlagsBits.MoveMembers, PermissionFlagsBits.ManageChannels]);
};

const applyPicker = async (interaction: UserSelectMenuInteraction<"cached">, picker: Picker, context: Context) => {
	const { channel, record } = context;
	await interaction.deferUpdate();

	const picked = interaction.values.filter(id => {
		const member = interaction.members.get(id);
		return member && canPick(member, picker, context);
	});
	const failed = interaction.values.filter(id => !picked.includes(id));

	if (picked.length) {
		const without = (ids: string[]) => ids.filter(id => !picked.includes(id));
		const withPicked = (ids: string[]) => [...without(ids), ...picked].slice(-MAX_LISTED);

		const updated = await changeAccess(channel, record, {
			allowed: picker === "invite" ? withPicked(record.allowed) : without(record.allowed),
			blocked: picker === "kick" ? withPicked(record.blocked) : without(record.blocked),
			...(picker === "transfer" && { ownerId: picked[0] }),
		});

		if (picker === "kick")
			for (const id of picked) {
				const { voice } = interaction.members.get(id)!;
				if (voice.channelId === channel.id)
					await voice.disconnect("Kicked by the channel owner").catch(() => null);
			}

		await refreshPanel(channel, updated);
	}

	const t = (key: string, ids: string[]) =>
		translateContext(interaction, `tempvoice:${key}_${picker.toUpperCase()}`, {
			users: ids.map(mention).join(", "),
		});
	const lines = [picked.length && (await t("DONE", picked)), failed.length && (await t("FAILED", failed))];

	await interaction.editReply({
		content: lines.filter(Boolean).join("\n"),
		components: [],
		allowedMentions: { parse: [] },
	});
};

const claim = async (interaction: PanelClick, { channel, record }: Context) => {
	const { member, guild } = interaction;
	if (member.voice.channelId !== channel.id)
		return replyError(interaction, "tempvoice:NOT_INSIDE", null, { ephemeral: true });
	if (guild.voiceStates.cache.get(record.ownerId)?.channelId === channel.id)
		return replyError(interaction, "tempvoice:OWNER_INSIDE", null, { ephemeral: true });

	await interaction.deferUpdate();

	const without = (ids: string[]) => ids.filter(id => id !== member.id);
	const updated = await changeAccess(channel, record, {
		ownerId: member.id,
		allowed: without(record.allowed),
		blocked: without(record.blocked),
	});
	await interaction.editReply(await buildPanel(guild.id, updated));
};

const handle = async (interaction: PanelClick | UserSelectMenuInteraction<"cached">) => {
	const { channel, member } = interaction;
	const record = await TempVoiceModel.findOne({ channelId: interaction.channelId }).lean();
	if (!record || channel?.type !== ChannelType.GuildVoice) return;

	const context = { channel, record };
	const action = interaction.customId.split(":")[1];

	if (action === "claim" && !interaction.isUserSelectMenu()) return claim(interaction, context);

	if (member.id !== record.ownerId && !member.permissions.has(PermissionFlagsBits.ManageChannels))
		return replyError(interaction, "tempvoice:NOT_OWNER", null, { ephemeral: true });

	const picker = PICKERS.find(name => name === action);
	if (interaction.isUserSelectMenu()) {
		if (picker) await applyPicker(interaction, picker, context);
		return;
	}

	if (picker) return showPicker(interaction, picker);
	if (action === "edit") return editChannel(interaction, context);
	if (action === "lock") return toggle(interaction, context, "locked");
	if (action === "hide") return toggle(interaction, context, "hidden");
};

componentRouter.register(PANEL_ID, async interaction => {
	if (!interaction.isButton() && !interaction.isMenuActionItem() && !interaction.isUserSelectMenu()) return;
	if (!interaction.inCachedGuild()) return;

	try {
		await handle(interaction);
	} catch (error) {
		logger.warn(`[TempVoice] Can't change ${interaction.channelId}:`, error);

		if (interaction.deferred)
			await interaction
				.followUp({
					content: await translateContext(interaction, "tempvoice:FAILED"),
					flags: MessageFlags.Ephemeral,
				})
				.catch(() => null);
	}
});
