import { ExtendedClient } from "@/structures/client.js";
import logger from "@/helpers/logger.js";
import { CommandHandler } from "./command-handler/index.js";
import { EventHandler } from "./event-handler/index.js";

export class Handlers {
	client: ExtendedClient;
	constructor(client: ExtendedClient) {
		this.client = client;

		this.init().catch(error => logger.error("Failed to load commands and events:", error));
	}

	private async init() {
		await this.client.i18n.ready;

		const eventHandler = new EventHandler(this.client);
		await eventHandler.init();

		const commandHandler = new CommandHandler(this.client);
		await commandHandler.init();
	}
}
