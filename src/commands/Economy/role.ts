import {
	buyCustomRole,
	editCustomRole,
	extendCustomRole,
	findCustomRole,
	MAX_ROLE_NAME,
	RoleResult,
} from "@/helpers/economy/custom-role.js";
import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { cooldownTime, formatCredits } from "@/helpers/economy/economy.js";
import { DAY, formatDuration } from "@/helpers/economy/shop.js";
import { createT, editReplyError, getLocalizedDesc, replyError } from "@/helpers/functions.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import { componentRouter } from "@/utils/component-router.js";
import { containerMessage, createContainer, createSeparator, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	ApplicationIntegrationType,
	ButtonBuilder,
	ButtonInteraction,
	ButtonStyle,
	ColorPickerBuilder,
	escapeMarkdown,
	Interaction,
	InteractionContextType,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
} from "discord.js";

const client = useClient();

const ROLE_ID = "ECO_ROLE";
const MODAL_TIMEOUT = 5 * 60 * 1000;
const DEFAULT_COLOR = 0x5865f2;

export const data: CommandData = {
	name: "role",
	...getLocalizedDesc("economy/role:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
	options: [],
};

const formatColor = (color: number) => `\`#${color.toString(16).padStart(6, "0").toUpperCase()}\``;

const render = async (interaction: Interaction<"cached">, status?: string) => {
	const t = createT(interaction, "economy/role");
	const { price, days } = (await getEconomySettings(interaction.guildId)).role;
	const [custom, memberData] = await Promise.all([
		findCustomRole(interaction.guild, interaction.user.id),
		client.getMemberData(interaction.guildId, interaction.user.id),
	]);

	const credits = await formatCredits(interaction, price);
	const duration = await formatDuration(interaction, days * DAY);

	const button = async (action: string, emoji: string, label: string, style: ButtonStyle) =>
		new ButtonBuilder()
			.setCustomId(`${ROLE_ID}:${action}`)
			.setEmoji(emoji)
			.setLabel(await t(label, { duration }))
			.setStyle(style);

	const last = memberData.roleStyle;
	const details = custom
		? [
				`${custom.role} ${formatColor(custom.role.colors.primaryColor)}`,
				await t("EXPIRES", { time: cooldownTime(custom.entry.expiresAt.getTime()) }),
			]
		: [await t("ABOUT")];
	if (!custom && last)
		details.push(await t("LAST", { name: escapeMarkdown(last.name), color: formatColor(last.color) }));
	details.push(await t("PRICE", { credits, duration }));

	const buttons = custom
		? [
				await button("edit", "✏️", "EDIT", ButtonStyle.Primary),
				await button("extend", "⏳", "EXTEND", ButtonStyle.Success),
			]
		: [await button("create", "🎨", "CREATE", ButtonStyle.Success)];

	const container = createContainer(custom?.role.colors.primaryColor ?? last?.color)
		.addTextDisplayComponents(createText(`## 🎨 ${await t("TITLE")}`))
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(createText(details.join("\n")))
		.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));

	if (status) container.addSeparatorComponents(createSeparator()).addTextDisplayComponents(createText(status));

	const cash = await t("CASH", { credits: await formatCredits(interaction, memberData.money) });

	return containerMessage(container.addTextDisplayComponents(createText(`-# ${cash}`)));
};

const describeResult = async (interaction: Interaction<"cached">, result: RoleResult, success: string) => {
	const t = createT(interaction, "economy/role");
	if (result.ok) return `✅ ${await t(success)}`;
	if (result.error === "DISABLED") return `❌ ${await t("misc:COMMAND_DISABLED")}`;

	const { price } = (await getEconomySettings(interaction.guildId)).role;

	return `❌ ${await t(`ERRORS:${result.error}`, { credits: await formatCredits(interaction, price) })}`;
};

const askStyle = async (interaction: ButtonInteraction<"cached">) => {
	const t = createT(interaction, "economy/role");
	const [custom, memberData] = await Promise.all([
		findCustomRole(interaction.guild, interaction.user.id),
		client.getMemberData(interaction.guildId, interaction.user.id),
	]);
	const last = memberData.roleStyle;
	const name = custom?.role.name ?? last?.name;
	const color = custom?.role.colors.primaryColor ?? last?.color;

	const nameInput = new TextInputBuilder()
		.setCustomId("name")
		.setStyle(TextInputStyle.Short)
		.setMaxLength(MAX_ROLE_NAME);
	if (name) nameInput.setValue(name.slice(0, MAX_ROLE_NAME));

	// Each click gets its own modal id, so an older modal can't pick up this one's submit
	const modalId = `${ROLE_ID}_MODAL:${interaction.id}`;

	await interaction.showModal(
		new ModalBuilder()
			.setCustomId(modalId)
			.setTitle(await t("TITLE"))
			.addLabelComponents(
				new LabelBuilder().setLabel(await t("NAME")).setTextInputComponent(nameInput),
				new LabelBuilder()
					.setLabel(await t("COLOR"))
					.setDescription(await t("COLOR_HINT"))
					.setColorPickerComponent(
						new ColorPickerBuilder().setCustomId("color").setDefaultColor(color || DEFAULT_COLOR),
					),
			),
	);

	const submitted = await interaction
		.awaitModalSubmit({ time: MODAL_TIMEOUT, filter: i => i.customId === modalId })
		.catch(() => null);
	if (!submitted?.isFromMessage()) return null;

	await submitted.deferUpdate();

	return {
		submitted,
		style: {
			name: submitted.fields.getTextInputValue("name"),
			color: submitted.fields.getPickedColor("color", true),
		},
	};
};

const create = async (interaction: ButtonInteraction<"cached">) => {
	const answer = await askStyle(interaction);
	if (!answer) return;

	const t = createT(interaction, "economy/role");
	const result = await buyCustomRole(interaction.member, answer.style, await t("TRANSACTION"));
	const status = await describeResult(interaction, result, "CREATED");
	await answer.submitted.editReply(await render(interaction, status));
};

const edit = async (interaction: ButtonInteraction<"cached">) => {
	const answer = await askStyle(interaction);
	if (!answer) return;

	const result = await editCustomRole(interaction.member, answer.style);
	const status = await describeResult(interaction, result, "EDITED");
	await answer.submitted.editReply(await render(interaction, status));
};

const extend = async (interaction: ButtonInteraction<"cached">) => {
	await interaction.deferUpdate();

	const t = createT(interaction, "economy/role");
	const result = await extendCustomRole(interaction.member, await t("TRANSACTION"));
	const status = await describeResult(interaction, result, "EXTENDED");
	await interaction.editReply(await render(interaction, status));
};

export const run = async ({ interaction }: SlashCommandProps) => {
	if (!interaction.inCachedGuild()) return;

	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await getEconomySettings(interaction.guildId)).role.enabled)
		return editReplyError(interaction, "misc:COMMAND_DISABLED");

	await interaction.editReply(await render(interaction));
};

componentRouter.register(ROLE_ID, async interaction => {
	if (!interaction.isButton() || !interaction.inCachedGuild()) return;

	// Checked before the modal, so nobody fills it in for nothing
	if (!(await getEconomySettings(interaction.guildId)).role.enabled)
		return void (await replyError(interaction, "misc:COMMAND_DISABLED", null, {
			prefixEmoji: "error",
			ephemeral: true,
		}));

	const [, action] = interaction.customId.split(":");
	if (action === "create") return create(interaction);
	if (action === "edit") return edit(interaction);
	if (action === "extend") return extend(interaction);
});
