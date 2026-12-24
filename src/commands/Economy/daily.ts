import { claimCooldown, cooldownTime, formatCredits } from "@/helpers/economy/economy.js";
import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { createT, editReplyError, formatReply, getLocalizedDesc } from "@/helpers/functions.js";
import { applyGoalBonus } from "@/helpers/economy/goal.js";
import { getPetBonus } from "@/helpers/economy/pets.js";
import { isTitleLocked, titleKey, TITLES } from "@/helpers/profile/titles.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import useClient from "@/utils/use-client.js";
import { ApplicationIntegrationType, InteractionContextType } from "discord.js";

const client = useClient();

const DAY = 24 * 60 * 60 * 1000;
const MAX_STREAK = 10;

export const data: CommandData = {
	name: "daily",
	...getLocalizedDesc("economy/daily:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
	options: [],
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply();

	const { daily } = await getEconomySettings(interaction.guildId!);
	if (!daily.enabled) return editReplyError(interaction, "misc:COMMAND_DISABLED");

	const memberData = await client.getMemberData(interaction.guildId!, interaction.user.id);
	const nextClaim = memberData.cooldowns.daily;

	const streak = nextClaim && Date.now() - nextClaim < DAY ? memberData.dailyStreak + 1 : 1;
	const reward = daily.reward + daily.streakBonus * (Math.min(streak, MAX_STREAK) - 1);
	const pet = await getPetBonus(interaction, memberData, "daily", reward);
	const goal = await applyGoalBonus(interaction, reward);
	const total = reward + pet.bonus + goal.bonus;
	const t = createT(interaction, "economy/daily");
	const label = await t("TRANSACTION");

	// The streak can end before the member looks at their titles
	const isRegular = streak >= TITLES.regular.goal!.target && isTitleLocked(memberData, "regular");
	const claimed = await claimCooldown(memberData, "daily", Date.now() + DAY, {
		$set: { dailyStreak: streak },
		$inc: { money: total },
		...(isRegular && { $addToSet: { cardItems: titleKey("regular") } }),
		$push: { transactions: { user: label, amount: total, date: Date.now(), type: "got" } },
	});

	if (!claimed) return editReplyError(interaction, "economy/daily:COOLDOWN", { time: cooldownTime(nextClaim) });

	recordCredits(interaction.guildId!, "daily", total);

	const key = streak >= MAX_STREAK ? "economy/daily:SUCCESS_MAX" : "economy/daily:SUCCESS";
	const content = await t(key, {
		credits: await formatCredits(interaction, reward),
		streak,
		next: await formatCredits(interaction, reward + (streak < MAX_STREAK ? daily.streakBonus : 0)),
	});

	const lines = [formatReply(content, "success")];
	if (pet.line) lines.push(`-# ${pet.line}`);
	if (goal.line) lines.push(`-# ${goal.line}`);
	if (isRegular) {
		const title = await t("economy/card:TITLES:regular");
		lines.push(`-# ${TITLES.regular.emoji} ${await t("economy/card:TITLE_EARNED", { title })}`);
	}

	await interaction.editReply({ content: lines.join("\n") });
};
