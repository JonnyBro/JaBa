import { translateContext } from "@/helpers/functions.js";
import { getBotSettings, isBlacklisted } from "@/services/bot-settings/index.js";
import useClient from "@/utils/use-client.js";
import { FastifyReply, FastifyRequest } from "fastify";
import { fail, isOwner } from "./utils.js";

/** For actions members do for themselves, with the same limits commands have. Works outside of guild routes too */
export const checkRestrictions = async (req: FastifyRequest, reply: FastifyReply) => {
	const userId = req.session.user!.id;
	const guild = req.guild ?? null;
	const t = (key: string, args?: Record<string, unknown>) =>
		guild
			? translateContext(guild, key, args)
			: useClient().i18n.translate(key, { lng: useClient().configService.get<string>("DEFAULT_LANG"), ...args });

	if (isBlacklisted("user", userId) || isBlacklisted("guild", guild?.id))
		return fail(reply, 403, await t("misc:BLACKLISTED"));

	const { enabled, message } = getBotSettings().maintenance;
	if (enabled && !isOwner(userId))
		return fail(reply, 503, await t(message ? "misc:MAINTENANCE_MESSAGE" : "misc:MAINTENANCE", { message }));
};

/** checkRestrictions for a whole group of routes, GET requests stay open */
export const restrictChanges = async (req: FastifyRequest, reply: FastifyReply) => {
	if (req.method !== "GET") return checkRestrictions(req, reply);
};

export const getActor = (req: FastifyRequest) => req.guild.members.fetch(req.session.user!.id).catch(() => null);

export const requireMember = async (req: FastifyRequest, reply: FastifyReply) => {
	if (!(await getActor(req))) return fail(reply, 404, "You're not on this server");
};
