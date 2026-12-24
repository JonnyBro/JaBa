import { getLocalizedDesc, replyError, replySuccess, translateContext } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import {
	createSuggestion,
	getSuggestionBlock,
	MAX_SUGGESTION,
	MIN_SUGGESTION,
} from "@/helpers/community/suggestions.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import {
	ApplicationIntegrationType,
	InteractionContextType,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
} from "discord.js";

const MODAL_ID = "SUGGEST_CREATE";
const MODAL_TIMEOUT = 15 * 60_000;

export const data: CommandData = {
	name: "suggest",
	...getLocalizedDesc("general/suggest:DESCRIPTION"),
	// eslint-disable-next-line camelcase
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
};

export const run = async ({ interaction }: SlashCommandProps) => {
	const { guild, user } = interaction;
	if (!guild) return;

	const t = (key: string) => translateContext(interaction, `general/suggest:${key}`);

	const block = await getSuggestionBlock(guild, user.id);
	if (block) return replyError(interaction, block[0], block[1], { ephemeral: true });

	const modalId = `${MODAL_ID}:${interaction.id}`;

	await interaction.showModal(
		new ModalBuilder()
			.setCustomId(modalId)
			.setTitle(await t("MODAL_TITLE"))
			.addLabelComponents(
				new LabelBuilder().setLabel(await t("TEXT")).setTextInputComponent(
					new TextInputBuilder()
						.setCustomId("text")
						.setPlaceholder(await t("TEXT_PLACEHOLDER"))
						.setStyle(TextInputStyle.Paragraph)
						.setMinLength(MIN_SUGGESTION)
						.setMaxLength(MAX_SUGGESTION)
						.setRequired(true),
				),
			),
	);

	const submitted = await interaction
		.awaitModalSubmit({ time: MODAL_TIMEOUT, filter: i => i.customId === modalId })
		.catch(() => null);
	if (!submitted) return;

	await submitted.deferReply({ flags: MessageFlags.Ephemeral });

	// Two forms could be open at once
	const text = submitted.fields.getTextInputValue("text").trim();
	const newBlock = text ? await getSuggestionBlock(guild, user.id) : (["general/suggest:EMPTY"] as const);
	if (newBlock) return replyError(submitted, newBlock[0], newBlock[1], { prefixEmoji: "error", edit: true });

	try {
		const url = await createSuggestion(guild, user.id, text);
		await replySuccess(submitted, "general/suggest:SENT", { url }, { prefixEmoji: "success", edit: true });
	} catch (error) {
		logger.warn(`[Suggestions] Can't post a suggestion in ${guild.id}:`, error);
		await replyError(submitted, "general/suggest:FAILED", null, { prefixEmoji: "error", edit: true });
	}
};
