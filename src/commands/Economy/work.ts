import { claimCooldown, cooldownTime, formatCredits } from "@/helpers/economy/economy.js";
import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { PROJECT_ROOT } from "@/constants/index.js";
import { editReplyError, formatReply, getLocalizedDesc, translateContext } from "@/helpers/functions.js";
import { currentJob, rollShift } from "@/helpers/economy/jobs.js";
import { getPetBonus } from "@/helpers/economy/pets.js";
import { hasEffect } from "@/helpers/economy/shop.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import useClient from "@/utils/use-client.js";
import { ApplicationIntegrationType, AttachmentBuilder, InteractionContextType } from "discord.js";
import { join } from "path";

const client = useClient();

const MINUTE = 60 * 1000;
const FORM_COOLDOWN = 30 * 1000;
const BOOST_MULTIPLIER = 2;
const APPLICATION_FORM = join(PROJECT_ROOT, "assets", "job-application.webp");

export const data: CommandData = {
	name: "work",
	...getLocalizedDesc("economy/work:DESCRIPTION"),
	// eslint-disable-next-line camelcase
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
	options: [],
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply();

	const { work } = await getEconomySettings(interaction.guildId!);
	if (!work.enabled) return editReplyError(interaction, "misc:COMMAND_DISABLED");

	const memberData = await client.getMemberData(interaction.guildId!, interaction.user.id);

	if (!memberData.cooldowns.work) {
		const claimed = await claimCooldown(memberData, "work", Date.now() + FORM_COOLDOWN);
		if (claimed)
			return interaction.editReply({
				content: await translateContext(interaction, "economy/work:FIRST_SHIFT"),
				files: [new AttachmentBuilder(APPLICATION_FORM, { name: "job-application.webp" })],
			});
	}

	const boosted = hasEffect(memberData, "workBoost");
	const job = currentJob(memberData);
	const { earned, fee, message } = rollShift(job, work.pay, boosted ? BOOST_MULTIPLIER : 1);
	const pet = await getPetBonus(interaction, memberData, "work", earned);
	const pay = earned - fee + pet.bonus;
	const label = await translateContext(interaction, "economy/work:TRANSACTION");

	const claimed = await claimCooldown(memberData, "work", Date.now() + work.cooldown * MINUTE, {
		$inc: { money: pay },
		$push: { transactions: { user: label, amount: pay, date: Date.now(), type: "got" } },
	});

	if (!claimed) {
		const { cooldowns } = await client.getMemberData(interaction.guildId!, interaction.user.id);
		return editReplyError(interaction, "economy/work:COOLDOWN", { time: cooldownTime(cooldowns.work) });
	}

	recordCredits(interaction.guildId!, "work", pay);

	const content = await translateContext(interaction, `economy/work:SHIFTS:${job}:${message}`, {
		credits: await formatCredits(interaction, earned),
	});

	const lines = [formatReply(content, "success")];
	if (boosted) lines.push(`-# ⚡ ${await translateContext(interaction, "economy/work:BOOSTED")}`);
	if (pet.line) lines.push(`-# ${pet.line}`);
	if (fee) {
		const name = await translateContext(interaction, `economy/jobs:FEES:${job}`);
		const credits = await formatCredits(interaction, pay);

		lines.push(`-# ${await translateContext(interaction, "economy/work:FEE", { name, fee, credits })}`);
	}

	await interaction.editReply({ content: lines.join("\n") });
};
