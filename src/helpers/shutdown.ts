import logger from "@/helpers/logger.js";
import { flushActivityStats } from "@/services/activity-stats/index.js";
import { flushCommandStats } from "@/services/command-stats/index.js";
import { CronManager } from "@/services/cron/index.js";
import { flushEconomyStats } from "@/services/economy-stats/index.js";
import { ExtendedClient } from "@/structures/client.js";

// Docker kills the container 10 seconds after asking it to stop
const TIMEOUT = 8000;

const flushStats = () => Promise.all([flushCommandStats(), flushEconomyStats(), flushActivityStats()]);

let isStopping = false;

export const shutdown = async (client: ExtendedClient, signal: string) => {
	// The second Ctrl+C doesn't wait
	if (isStopping) return process.exit(1);
	isStopping = true;

	logger.info(`Got ${signal}, stopping...`);
	setTimeout(() => {
		logger.warn("Stopping took too long, some data may be lost");
		process.exit(1);
	}, TIMEOUT);

	try {
		// Save what we have first, the nightly task can take longer than the timeout
		await flushStats();
		await CronManager.getInstance().finish();
		await flushStats();
		await client.db.disconnect();
	} catch (error) {
		logger.error("Failed to stop properly:", error);
	}

	// No client.destroy(): it would take the bot out of voice channels, and the music couldn't resume after a restart
	process.exit(0);
};
