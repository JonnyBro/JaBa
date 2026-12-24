import { claimCooldown, cooldownTime, formatCredits } from "@/helpers/economy/economy.js";
import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { editReplyError, formatReply, getLocalizedDesc, translateContext } from "@/helpers/functions.js";
import { getPetBonus } from "@/helpers/economy/pets.js";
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
	// eslint-disable-next-line camelcase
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
	const label = await translateContext(interaction, "economy/daily:TRANSACTION");

	const claimed = await claimCooldown(memberData, "daily", Date.now() + DAY, {
		$set: { dailyStreak: streak },
		$inc: { money: reward + pet.bonus },
		$push: { transactions: { user: label, amount: reward + pet.bonus, date: Date.now(), type: "got" } },
	});

	if (!claimed) return editReplyError(interaction, "economy/daily:COOLDOWN", { time: cooldownTime(nextClaim) });

	recordCredits(interaction.guildId!, "daily", reward + pet.bonus);

	const key = streak >= MAX_STREAK ? "economy/daily:SUCCESS_MAX" : "economy/daily:SUCCESS";
	const content = await translateContext(interaction, key, {
		credits: await formatCredits(interaction, reward),
		streak,
		next: await formatCredits(interaction, reward + (streak < MAX_STREAK ? daily.streakBonus : 0)),
	});

	const lines = [formatReply(content, "success")];
	if (pet.line) lines.push(`-# ${pet.line}`);

	await interaction.editReply({ content: lines.join("\n") });
};
