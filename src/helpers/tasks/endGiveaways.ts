import { endGiveaway } from "@/helpers/community/giveaways.js";
import logger from "@/helpers/logger.js";
import GiveawayModel from "@/models/GiveawayModel.js";
import { CronTaskData } from "@/types.js";
import useClient from "@/utils/use-client.js";

export const data: CronTaskData = {
	name: "endGiveaways",
	task: async () => {
		const giveaways = await GiveawayModel.find(
			{ ended: false, endsAt: { $lte: new Date() } },
			{ guildId: 1 },
		).lean();

		for (const giveaway of giveaways) {
			// Waits until Discord is back
			if (useClient().guilds.cache.get(giveaway.guildId)?.available === false) continue;

			await endGiveaway(giveaway._id.toString()).catch(error =>
				logger.error(`[Giveaways] Failed to end ${giveaway._id}:`, error),
			);
		}
	},
	schedule: "* * * * *",
};
