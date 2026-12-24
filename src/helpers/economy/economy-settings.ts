import { formatCredits } from "@/helpers/economy/economy.js";
import { EconomySettings } from "@/models/GuildModel.js";
import useClient from "@/utils/use-client.js";
import { Interaction } from "discord.js";

export const getEconomySettings = async (guildId: string): Promise<EconomySettings> =>
	(await useClient().getGuildSettings(guildId)).plugins.economy;

/** Locale key of the reason why this bet can't be played here, null when it's fine */
export const checkBet = async (interaction: Interaction, game: "slots" | "coinflip", bet: number) => {
	const { enabled, minBet, maxBet } = (await getEconomySettings(interaction.guildId!))[game];

	if (!enabled) return { key: "misc:COMMAND_DISABLED" };
	if (bet >= minBet && bet <= maxBet) return null;

	const [min, max] = await Promise.all([formatCredits(interaction, minBet), formatCredits(interaction, maxBet)]);

	return { key: "misc:BET_RANGE", args: { min, max } };
};
