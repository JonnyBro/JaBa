import useClient from "@/utils/use-client.js";
import { PermissionsBitField } from "discord.js";
import { FastifyInstance } from "fastify";
import { fail, isOwner } from "../../utils.js";
import activityRoutes from "./activity.js";
import auditRoutes from "./audit.js";
import economyRoutes from "./economy.js";
import economySettingsRoutes from "./economy-settings.js";
import economyStatsRoutes from "./economy-stats.js";
import emojisRoutes from "./emojis.js";
import gameServersRoutes from "./gameservers.js";
import giveawaysRoutes, { manageGiveawaysRoutes } from "./giveaways.js";
import goalRoutes from "./goal.js";
import greetingsRoutes from "./greetings.js";
import honeypotRoutes from "./honeypot.js";
import infoRoutes from "./info.js";
import leaderboardRoutes from "./leaderboard.js";
import levelsRoutes from "./levels.js";
import lotteryRoutes from "./lottery.js";
import meRoutes from "./me.js";
import membersRoutes from "./members.js";
import messagesRoutes from "./messages.js";
import modlogRoutes from "./modlog.js";
import musicRoutes from "./music.js";
import overviewRoutes from "./overview.js";
import pollsRoutes from "./polls.js";
import scheduledRoutes from "./scheduled.js";
import settingsRoutes from "./settings.js";
import shopRoutes from "./shop.js";
import starboardRoutes from "./starboard.js";
import suggestionsRoutes from "./suggestions.js";
import tempVoiceRoutes from "./temp-voice.js";
import ticketsRoutes from "./tickets.js";
import warnsRoutes from "./warns.js";

export default async function guildRoutes(fastify: FastifyInstance) {
	fastify.decorateRequest("guild", null as never);
	fastify.decorateRequest("canManage", false);

	fastify.addHook("preHandler", async (req, reply) => {
		const user = req.session.user;
		if (!user) return fail(reply, 401, "Not signed in");

		const guild = useClient().guilds.cache.get((req.params as { id: string }).id);
		const member = guild && (await guild.members.fetch(user.id).catch(() => null));
		if (!guild || (!member && !isOwner(user.id))) return fail(reply, 403, "No access to this server");

		req.guild = guild;
		req.canManage = isOwner(user.id) || !!member?.permissions.has(PermissionsBitField.Flags.ManageGuild);
	});

	await fastify.register(infoRoutes);
	await fastify.register(musicRoutes);
	await fastify.register(leaderboardRoutes);
	await fastify.register(meRoutes);
	await fastify.register(economyRoutes);
	await fastify.register(giveawaysRoutes);

	await fastify.register(async manage => {
		manage.addHook("preHandler", async (req, reply) => {
			if (!req.canManage) return fail(reply, 403, "You need the Manage Server permission");
		});

		await manage.register(overviewRoutes);
		await manage.register(settingsRoutes);
		await manage.register(membersRoutes);
		await manage.register(manageGiveawaysRoutes);
		await manage.register(pollsRoutes);
		await manage.register(emojisRoutes);
		await manage.register(greetingsRoutes);
		await manage.register(levelsRoutes);
		await manage.register(shopRoutes);
		await manage.register(economySettingsRoutes);
		await manage.register(lotteryRoutes);
		await manage.register(goalRoutes);
		await manage.register(economyStatsRoutes);
		await manage.register(activityRoutes);
		await manage.register(tempVoiceRoutes);
		await manage.register(starboardRoutes);
		await manage.register(suggestionsRoutes);
		await manage.register(ticketsRoutes);
		await manage.register(warnsRoutes);
		await manage.register(modlogRoutes);
		await manage.register(honeypotRoutes);
		await manage.register(gameServersRoutes);
		await manage.register(messagesRoutes);
		await manage.register(scheduledRoutes);
		await manage.register(auditRoutes);
	});
}
