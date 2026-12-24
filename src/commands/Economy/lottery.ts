import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { cooldownTime, formatCredits } from "@/helpers/economy/economy.js";
import { buyTickets, countTickets, getLastLottery, getLottery, getPrize } from "@/helpers/economy/lottery.js";
import { DAY, formatDuration } from "@/helpers/economy/shop.js";
import { createT, editReplyError, getLocalizedDesc } from "@/helpers/functions.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import { componentRouter } from "@/utils/component-router.js";
import { containerMessage, createContainer, createSeparator, createText } from "@/utils/create-container.js";
import {
	ActionRowBuilder,
	ApplicationIntegrationType,
	ButtonBuilder,
	ButtonStyle,
	Interaction,
	InteractionContextType,
	MessageFlags,
} from "discord.js";

const LOTTERY_ID = "ECO_LOTTERY";
const TICKET_COUNTS = [1, 5, 10];

export const data: CommandData = {
	name: "lottery",
	...getLocalizedDesc("economy/lottery:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
	options: [],
};

const render = async (interaction: Interaction<"cached">) => {
	const t = createT(interaction, "economy/lottery");
	const settings = (await getEconomySettings(interaction.guildId)).lottery;
	const [lottery, last] = await Promise.all([getLottery(interaction.guildId), getLastLottery(interaction.guildId)]);
	const { ticketPrice, fee } = lottery ?? settings;

	const details = lottery
		? [
				await t("PRIZE", { credits: await formatCredits(interaction, getPrize(lottery)) }),
				await t("SOLD", { tickets: countTickets(lottery.entries), members: lottery.entries.length }),
				await t("DRAW", {
					time: cooldownTime(lottery.drawsAt.getTime()),
					channel: `<#${lottery.channelId}>`,
				}),
			]
		: [await t("EMPTY", { duration: await formatDuration(interaction, settings.days * DAY) })];

	const rules = await t("RULES", {
		credits: await formatCredits(interaction, ticketPrice),
		limit: settings.maxTickets,
	});
	details.push("", fee ? `${rules}. ${await t("FEE", { fee })}` : rules);

	const buttons = await Promise.all(
		TICKET_COUNTS.filter(count => count <= settings.maxTickets).map(async count =>
			new ButtonBuilder()
				.setCustomId(`${LOTTERY_ID}:${count}:${ticketPrice}`)
				.setEmoji("🎟️")
				.setLabel(await t("BUY", { count }))
				.setStyle(ButtonStyle.Success),
		),
	);

	const container = createContainer()
		.addTextDisplayComponents(createText(`## 🎟️ ${await t("TITLE")}`))
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(createText(details.join("\n")))
		.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));

	if (last) {
		const credits = await formatCredits(interaction, last.prize);
		const text = await t("LAST", { user: `<@${last.winnerId}>`, credits });
		container.addTextDisplayComponents(createText(`-# ${text}`));
	}

	return containerMessage(container);
};

export const run = async ({ interaction }: SlashCommandProps) => {
	if (!interaction.inCachedGuild()) return;

	await interaction.deferReply();

	if (!(await getEconomySettings(interaction.guildId)).lottery.enabled)
		return editReplyError(interaction, "misc:COMMAND_DISABLED");

	await interaction.editReply(await render(interaction));
};

componentRouter.register(LOTTERY_ID, async interaction => {
	if (!interaction.isButton() || !interaction.inCachedGuild()) return;

	await interaction.deferUpdate();

	const [, count, price] = interaction.customId.split(":").map(Number);
	const t = createT(interaction, "economy/lottery");
	const result = await buyTickets(interaction.member, interaction.channelId, count, price);

	let content: string;
	if (result.ok)
		content = `✅ ${await t("BOUGHT", { tickets: result.tickets, chance: Math.round(result.chance * 10) / 10 })}`;
	else if (result.error === "DISABLED") content = `❌ ${await t("misc:COMMAND_DISABLED")}`;
	else {
		const { maxTickets } = (await getEconomySettings(interaction.guildId)).lottery;
		const credits = await formatCredits(interaction, count * price);
		content = `❌ ${await t(`ERRORS:${result.error}`, { credits, limit: maxTickets })}`;
	}

	await interaction.editReply(await render(interaction));
	await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
});
