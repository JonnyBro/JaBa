import MongooseAdapter from "@/adapters/database/MongooseAdapter.js";
import { SUPER_CONTEXT } from "@/constants/index.js";
import { Handlers } from "@/handlers/index.js";
import logger from "@/helpers/logger.js";
import { QueueChangesNotifier } from "@/helpers/music-events.js";
import { runMigrations } from "@/migrations/index.js";
import { loadBotSettings } from "@/services/bot-settings/index.js";
import { startActivityStats } from "@/services/activity-stats/index.js";
import { startCommandStats } from "@/services/command-stats/index.js";
import { startEconomyStats } from "@/services/economy-stats/index.js";
import ConfigService from "@/services/config/index.js";
import InternationalizationService from "@/services/languages/index.js";
import { CommandFileObject } from "@/types.js";
import { Client, ClientOptions, User } from "discord.js";
import { LavalinkManager } from "lavalink-client";

export class ExtendedClient extends Client<true> {
	configService = new ConfigService().loadConfig();
	db = new MongooseAdapter(this.configService.get<string>("MONGODB_URI"));
	i18n = new InternationalizationService(this);
	commands: CommandFileObject[] = [];
	lavalink = new LavalinkManager({
		nodes: [
			{
				id: "main",
				host: this.configService.get<string>("LAVALINK_HOST") || "localhost",
				port: Number(this.configService.get<string>("LAVALINK_PORT")) || 2333,
				authorization: this.configService.get<string>("LAVALINK_PASSWORD"),
				secure: this.configService.get<string>("LAVALINK_SECURE") === "true",
				retryAmount: Infinity,
				retryDelay: 10_000,
			},
		],
		sendToShard: (guildId, payload) => this.guilds.cache.get(guildId)?.shard?.send(payload),
		autoSkip: true,
		autoSkipOnResolveError: true,
		playerOptions: {
			defaultSearchPlatform: "ytmsearch",
			// Resolve JSON from Lavalink back to a real User
			requesterTransformer: (requester: unknown) => {
				if (requester instanceof User) return requester;

				const id = (requester as { id?: unknown } | null)?.id;
				if (typeof id !== "string") return requester;

				return (id === this.user?.id ? this.user : this.users.cache.get(id)) ?? requester;
			},
			onDisconnect: {
				autoReconnect: true,
				destroyPlayer: false,
			},
			onEmptyQueue: {
				destroyAfterMs: 60_000,
				autoPlayFunction: async (player, lastTrack) =>
					(await import("@/helpers/music.js")).autoPlayFunction(player, lastTrack),
			},
		},
		queueOptions: {
			maxPreviousTracks: 25,
			queueChangesWatcher: new QueueChangesNotifier(),
		},
	});

	constructor(options: ClientOptions) {
		if (SUPER_CONTEXT.getStore()) return SUPER_CONTEXT.getStore() as ExtendedClient;

		super(options);

		new Handlers(this);

		SUPER_CONTEXT.enterWith(this);
	}

	async init() {
		try {
			await this.db.connect();
			await runMigrations();
			await loadBotSettings();
			startCommandStats();
			startEconomyStats();
			startActivityStats();

			await this.login(this.configService.get<string>("TOKEN"));
		} catch (error) {
			logger.error("Failed to start the bot:", error);

			process.exit(1);
		}
	}

	async getGuildData(guildId: string) {
		const { default: GuildModel } = await import("@/models/GuildModel.js");
		const guildData = await this.db.findOneOrCreate(GuildModel, { id: guildId });

		return guildData;
	}

	async getGuildsData() {
		const { default: GuildModel } = await import("@/models/GuildModel.js");
		const guildsData = await this.db.find(GuildModel);

		return guildsData;
	}

	async getUserData(userID: string) {
		const { default: UserModel } = await import("@/models/UserModel.js");
		const userData = await this.db.findOneOrCreate(UserModel, { id: userID });

		return userData;
	}

	async getUsersData() {
		const { default: UserModel } = await import("@/models/UserModel.js");
		const usersData = await this.db.find(UserModel);

		return usersData;
	}

	async getMemberData(guildID: string, memberId: string) {
		const { default: MemberModel } = await import("@/models/MemberModel.js");
		const memberData = await this.db.findOneOrCreate(MemberModel, {
			id: memberId,
			guildID,
		});

		return memberData;
	}

	async getMembersData(guildID: string) {
		const { default: MemberModel } = await import("@/models/MemberModel.js");
		const membersData = await this.db.find(MemberModel, {
			guildID,
		});

		return membersData;
	}
}
