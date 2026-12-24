import { cooldownTime, formatCredits } from "@/helpers/economy/economy.js";
import {
	contribute,
	describeReward,
	getGoal,
	getGoalBonus,
	givenBy,
	GoalResult,
	maxPerMember,
	topEntries,
} from "@/helpers/economy/goal.js";
import { createT, getLocalizedDesc, progressBar } from "@/helpers/functions.js";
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
	escapeMarkdown,
	Interaction,
	InteractionContextType,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	ModalMessageModalSubmitInteraction,
	TextInputBuilder,
	TextInputStyle,
} from "discord.js";

const client = useClient();

const GOAL_ID = "ECO_GOAL";
const AMOUNTS = [100, 1000];
const TOP_SIZE = 5;
const MODAL_TIMEOUT = 5 * 60 * 1000;

export const data: CommandData = {
	name: "goal",
	...getLocalizedDesc("economy/goal:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
	options: [],
};

const render = async (interaction: Interaction<"cached">) => {
	const t = createT(interaction, "economy/goal");
	const [goal, bonus] = await Promise.all([getGoal(interaction.guildId), getGoalBonus(interaction.guildId)]);
	const container = createContainer();

	if (goal) {
		const share = goal.collected / goal.target;
		const details = [
			`${progressBar(share)} **${Math.floor(share * 100)}%**`,
			await t("COLLECTED", {
				collected: await formatCredits(interaction, goal.collected),
				target: await formatCredits(interaction, goal.target),
			}),
		];
		if (goal.endsAt) details.push(await t("ENDS", { time: cooldownTime(goal.endsAt.getTime()) }));
		if (goal.share < 100)
			details.push(await t("MAX", { credits: await formatCredits(interaction, maxPerMember(goal)) }));

		container
			.addTextDisplayComponents(createText(`## 🎯 ${escapeMarkdown(goal.title)}`))
			.addSeparatorComponents(createSeparator())
			.addTextDisplayComponents(
				createText(details.join("\n")),
				createText(`**${await t("REWARD")}**\n${await describeReward(interaction, goal.reward)}`),
			);

		if (goal.entries.length) {
			const top = await Promise.all(
				topEntries(goal, TOP_SIZE).map(
					async ({ userId, amount }, i) =>
						`${i + 1}. <@${userId}> - ${await formatCredits(interaction, amount)}`,
				),
			);
			container.addTextDisplayComponents(createText(`**${await t("TOP")}**\n${top.join("\n")}`));
		}

		const buttons = AMOUNTS.map(amount =>
			new ButtonBuilder()
				.setCustomId(`${GOAL_ID}:${amount}`)
				.setEmoji("🪙")
				.setLabel(String(amount))
				.setStyle(ButtonStyle.Success),
		);
		buttons.push(
			new ButtonBuilder()
				.setCustomId(`${GOAL_ID}:custom`)
				.setLabel(await t("CUSTOM"))
				.setStyle(ButtonStyle.Secondary),
		);
		container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));
	} else container.addTextDisplayComponents(createText(`## 🎯 ${await t("TITLE")}\n${await t("EMPTY")}`));

	if (bonus) {
		const text = await t("BONUS_ACTIVE", {
			percent: bonus.reward.percent,
			time: cooldownTime(bonus.bonusUntil!.getTime()),
		});
		container.addTextDisplayComponents(createText(`-# ${text}`));
	}

	return containerMessage(container);
};

const describeResult = async (interaction: Interaction<"cached">, result: GoalResult, wanted: number) => {
	const t = createT(interaction, "economy/goal");
	if (result.ok)
		return `✅ ${await t("GIVEN", {
			credits: await formatCredits(interaction, result.amount),
			total: await formatCredits(interaction, result.total),
		})}`;

	return `❌ ${await t(`ERRORS:${result.error}`, { credits: await formatCredits(interaction, wanted) })}`;
};

const askAmount = async (interaction: ButtonInteraction<"cached">) => {
	const t = createT(interaction, "economy/goal");
	// Each click gets its own modal id, so an older modal can't pick up this one's submit
	const modalId = `${GOAL_ID}_MODAL:${interaction.id}`;
	const [goal, memberData] = await Promise.all([
		getGoal(interaction.guildId),
		client.getMemberData(interaction.guildId, interaction.user.id),
	]);
	const room = goal
		? Math.min(
				maxPerMember(goal) - givenBy(goal, interaction.user.id),
				goal.target - goal.collected,
				memberData.money,
			)
		: 0;

	await interaction.showModal(
		new ModalBuilder()
			.setCustomId(modalId)
			.setTitle(await t("CUSTOM"))
			.addLabelComponents(
				new LabelBuilder()
					.setLabel(await t("AMOUNT"))
					.setDescription(await t("AMOUNT_HINT", { max: Math.max(0, room) }))
					.setTextInputComponent(
						new TextInputBuilder().setCustomId("amount").setStyle(TextInputStyle.Short).setMaxLength(12),
					),
			),
	);

	const submitted = await interaction
		.awaitModalSubmit({ time: MODAL_TIMEOUT, filter: i => i.customId === modalId })
		.catch(() => null);
	if (!submitted?.isFromMessage()) return null;

	await submitted.deferUpdate();

	return { submitted, amount: Number(submitted.fields.getTextInputValue("amount").replace(/[\s,]/g, "")) };
};

const give = async (
	interaction: ButtonInteraction<"cached"> | ModalMessageModalSubmitInteraction<"cached">,
	amount: number,
) => {
	const isValid = Number.isSafeInteger(amount) && amount > 0;
	const content = isValid
		? await describeResult(interaction, await contribute(interaction.member, amount), amount)
		: `❌ ${await createT(interaction, "misc")("MORE_THAN_ZERO")}`;

	await interaction.editReply(await render(interaction));
	await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
};

export const run = async ({ interaction }: SlashCommandProps) => {
	if (!interaction.inCachedGuild()) return;

	await interaction.deferReply();
	await interaction.editReply(await render(interaction));
};

componentRouter.register(GOAL_ID, async interaction => {
	if (!interaction.isButton() || !interaction.inCachedGuild()) return;

	const [, action] = interaction.customId.split(":");
	if (action === "custom") {
		const answer = await askAmount(interaction);
		if (answer) await give(answer.submitted, answer.amount);
		return;
	}

	await interaction.deferUpdate();
	await give(interaction, Number(action));
});
