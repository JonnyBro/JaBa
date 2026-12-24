import { CLIENT_ALLOWED_MENTIONS, CLIENT_INTENTS, CLIENT_PARTIALS } from "@/constants/index.js";
import logger from "@/helpers/logger.js";
import { shutdown } from "@/helpers/shutdown.js";
import { ExtendedClient } from "@/structures/client.js";

const client = new ExtendedClient({
	intents: CLIENT_INTENTS,
	partials: CLIENT_PARTIALS,
	allowedMentions: CLIENT_ALLOWED_MENTIONS,
});

void client.init();

client.on("warn", logger.warn).on("error", logger.error);

process.on("unhandledRejection", logger.error).on("uncaughtException", logger.error);

for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void shutdown(client, signal));
