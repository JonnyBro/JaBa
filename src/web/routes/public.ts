import {
	getCategoryFromPath,
	getCommandType,
	getDescriptionKey,
	getLocaleNamespace,
	isContextCommand,
} from "@/helpers/commands.js";
import { giveRep } from "@/helpers/economy/economy.js";
import { sampleBackground, sampleFrame } from "@/helpers/profile/samples.js";
import { isBackground, isFrame } from "@/helpers/profile/style.js";
import UserModel from "@/models/UserModel.js";
import useClient from "@/utils/use-client.js";
import { ApplicationCommandType, InteractionContextType } from "discord.js";
import { FastifyInstance } from "fastify";
import { checkRestrictions } from "../member.js";
import { fail, requireUser, send } from "../utils.js";

const LEADERBOARD_LIMIT = 50;
const LEADERBOARD_CACHE_MS = 60_000;

let repCache: { at: number; items: unknown[] } | null = null;

const STEAM_ADDRESS = /^[a-z0-9.-]+:\d{1,5}$/i;

export default async function publicRoutes(fastify: FastifyInstance) {
	// Discord link buttons only take http(s), so the "Connect" button of game servers goes through here
	fastify.get("/api/connect/:address", async (req, reply) => {
		const { address } = req.params as { address: string };
		if (!STEAM_ADDRESS.test(address)) return fail(reply, 400, "Invalid address");

		const url = `steam://connect/${address}`;

		return reply
			.type("text/html")
			.send(
				`<!DOCTYPE html><meta charset=utf-8><meta http-equiv=refresh content="0;url=${url}">` +
					`<title>${address}</title><p>Opening Steam... <a href="${url}">Connect to ${address}</a></p>`,
			);
	});

	fastify.get("/api/profile-card/:kind/:id", async (req, reply) => {
		const { kind, id } = req.params as { kind: string; id: string };

		let image: Buffer | null = null;
		if (kind === "background" && isBackground(id)) image = await sampleBackground(id);
		else if (kind === "frame" && isFrame(id)) image = await sampleFrame(id);
		if (!image) return fail(reply, 404, "Not found");

		return reply.type("image/webp").header("Cache-Control", "public, max-age=3600").send(image);
	});

	fastify.get("/api/commands", async (req, reply) => {
		const client = useClient();
		const lng = client.i18n.findLanguage((req.query as { lang?: string }).lang);
		const t = (key: string) => client.i18n.translate(key, { lng });

		const commands = client.commands
			.filter(cmd => !cmd.options?.devOnly)
			.map(cmd => {
				const namespace = getLocaleNamespace(cmd);
				const context = isContextCommand(cmd);

				return {
					name: cmd.data.name,
					displayName: context ? t(`${namespace}:CONTEXT_NAME`) : `/${cmd.data.name}`,
					category: t(`general/help:CATEGORIES:${getCategoryFromPath(cmd.filePath)}`),
					description: t(getDescriptionKey(cmd)),
					type: context
						? getCommandType(cmd) === ApplicationCommandType.User
							? "user"
							: "message"
						: "slash",
					guildOnly: !!cmd.data.contexts?.every(c => c === InteractionContextType.Guild),
					usage: context ? "" : t(`${namespace}:USAGE`),
					examples: context ? "" : t(`${namespace}:EXAMPLES`),
				};
			})
			.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

		return send(reply, commands);
	});

	fastify.get("/api/leaderboard/rep", async (_req, reply) => {
		if (repCache && Date.now() - repCache.at < LEADERBOARD_CACHE_MS) return send(reply, repCache.items);

		const client = useClient();
		const docs = await UserModel.find({ rep: { $gt: 0 } })
			.sort({ rep: -1 })
			.limit(LEADERBOARD_LIMIT)
			.lean();

		const items = await Promise.all(
			docs.map(async (doc, i) => {
				const user = await client.users.fetch(doc.id).catch(() => null);

				return {
					position: i + 1,
					id: doc.id,
					displayName: user?.globalName ?? user?.username ?? doc.id,
					avatar: user?.displayAvatarURL({ size: 64 }) ?? null,
					rep: doc.rep,
				};
			}),
		);

		repCache = { at: Date.now(), items };

		return send(reply, items);
	});

	fastify.post("/api/users/:userId/rep", { preHandler: [requireUser, checkRestrictions] }, async (req, reply) => {
		const giverId = req.session.user!.id;
		const { userId } = req.params as { userId: string };

		const valid = /^\d{17,20}$/.test(userId);
		const user =
			valid &&
			(await useClient()
				.users.fetch(userId)
				.catch(() => null));
		if (!user) return fail(reply, 404, "User not found");
		if (user.bot || user.id === giverId) return fail(reply, 400, "You can't give reputation to this user");

		const result = await giveRep(giverId, user.id);
		if (result.given) repCache = null;

		return send(reply, result);
	});
}
