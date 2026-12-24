import { formatCredits } from "@/helpers/economy/economy.js";
import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { getLocalizedDesc, translateContext } from "@/helpers/functions.js";
import {
	currentJob,
	isJob,
	JOB_IDS,
	JobId,
	JOBS,
	knowsJob,
	learnJob,
	shiftPay,
	switchJob,
} from "@/helpers/economy/jobs.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import { componentRouter } from "@/utils/component-router.js";
import { containerMessage, createContainer, createSeparator, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	ApplicationIntegrationType,
	ButtonBuilder,
	ButtonStyle,
	Interaction,
	InteractionContextType,
	MessageFlags,
	StringSelectMenuBuilder,
} from "discord.js";

const client = useClient();

const JOBS_ID = "ECO_JOBS";
const JOBS_SELECT_ID = "ECO_JOBS_SELECT";

export const data: CommandData = {
	name: "jobs",
	...getLocalizedDesc("economy/jobs:DESCRIPTION"),
	// eslint-disable-next-line camelcase
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
	options: [],
};

const t = (interaction: Interaction, key: string, args?: Record<string, unknown>) =>
	translateContext(interaction, `economy/jobs:${key}`, args);

const getMember = (interaction: Interaction) => client.getMemberData(interaction.guildId!, interaction.user.id);

const payRange = async (interaction: Interaction, id: JobId) => {
	const { work } = await getEconomySettings(interaction.guildId!);
	const [min, max] = shiftPay(id, work.pay);

	return t(interaction, "PAY", { min, max });
};

const renderList = async (interaction: Interaction, status?: string) => {
	const memberData = await getMember(interaction);
	const active = currentJob(memberData);

	const jobs = await Promise.all(
		JOB_IDS.map(async id => {
			const { emoji, price, level } = JOBS[id];
			const known = knowsJob(memberData, id);
			const locked = !known && memberData.level < level;

			let state = await t(interaction, "KNOWN");
			if (id === active) state = await t(interaction, "ACTIVE");
			else if (!known) state = await formatCredits(interaction, price);

			return {
				id,
				emoji,
				name: await t(interaction, `NAMES:${id}`),
				pay: await payRange(interaction, id),
				state: locked ? `${state}, ${await t(interaction, "LEVEL", { level })}` : state,
			};
		}),
	);

	const cash = await t(interaction, "CASH", { credits: await formatCredits(interaction, memberData.money) });
	const container = createContainer()
		.addTextDisplayComponents(createText(`## 💼 ${await t(interaction, "TITLE")}\n-# ${cash}`))
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(
			createText(jobs.map(job => `${job.emoji} **${job.name}** | ${job.state}\n-# ${job.pay}`).join("\n")),
		)
		.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(JOBS_SELECT_ID)
					.setPlaceholder(await t(interaction, "SELECT"))
					.addOptions(
						jobs.map(job => ({
							label: job.name,
							description: job.state.replace(/\*/g, ""),
							value: job.id,
							emoji: job.emoji,
						})),
					),
			),
		);

	if (status) container.addSeparatorComponents(createSeparator()).addTextDisplayComponents(createText(status));

	return containerMessage(container.addTextDisplayComponents(createText(`-# ${await t(interaction, "FEE_HINT")}`)));
};

const renderJob = async (interaction: Interaction, id: JobId, status?: string) => {
	const memberData = await getMember(interaction);
	const { emoji, price, level } = JOBS[id];
	const locked = memberData.level < level;

	const details = [
		await t(interaction, "PRICE", { credits: await formatCredits(interaction, price) }),
		await payRange(interaction, id),
		await t(interaction, "FEE", { fee: await t(interaction, `FEES:${id}`) }),
		level > 0 && (await t(interaction, "LEVEL_NOW", { level, current: memberData.level })),
	].filter(Boolean);

	const container = createContainer()
		.addTextDisplayComponents(createText(`## ${emoji} ${await t(interaction, `NAMES:${id}`)}`))
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(createText(details.join("\n")))
		.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId(`${JOBS_ID}:learn:${id}`)
					.setLabel(await t(interaction, "LEARN"))
					.setEmoji("🎓")
					.setStyle(ButtonStyle.Success)
					.setDisabled(locked),
				new ButtonBuilder()
					.setCustomId(`${JOBS_ID}:back`)
					.setLabel(await t(interaction, "BACK"))
					.setEmoji("⬅️")
					.setStyle(ButtonStyle.Secondary),
			),
		);

	if (status) container.addSeparatorComponents(createSeparator()).addTextDisplayComponents(createText(status));

	const cash = await t(interaction, "CASH", { credits: await formatCredits(interaction, memberData.money) });

	return containerMessage(container.addTextDisplayComponents(createText(`-# ${cash}`)));
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	await interaction.editReply(await renderList(interaction));
};

componentRouter.register(JOBS_SELECT_ID, async interaction => {
	if (!interaction.isStringSelectMenu()) return;

	const [id] = interaction.values;
	if (!isJob(id)) return;

	await interaction.deferUpdate();

	const memberData = await getMember(interaction);
	if (!knowsJob(memberData, id)) return void (await interaction.editReply(await renderJob(interaction, id)));

	await switchJob(memberData, id);

	const job = await t(interaction, `NAMES:${id}`);
	await interaction.editReply(await renderList(interaction, `✅ ${await t(interaction, "SWITCHED", { job })}`));
});

componentRouter.register(JOBS_ID, async interaction => {
	if (!interaction.isButton()) return;

	const [, action, id] = interaction.customId.split(":");

	await interaction.deferUpdate();

	if (action !== "learn" || !isJob(id)) return void (await interaction.editReply(await renderList(interaction)));

	const memberData = await getMember(interaction);
	const job = await t(interaction, `NAMES:${id}`);

	// Already learned, for example in another copy of this message
	if (knowsJob(memberData, id)) return void (await interaction.editReply(await renderList(interaction)));

	if (await learnJob(memberData, id, await t(interaction, "TRANSACTION", { job })))
		return void (await interaction.editReply(
			await renderList(interaction, `✅ ${await t(interaction, "LEARNED", { job })}`),
		));

	const error = await t(interaction, "NOT_ENOUGH", { credits: await formatCredits(interaction, JOBS[id].price) });
	await interaction.editReply(await renderJob(interaction, id, `❌ ${error}`));
});
