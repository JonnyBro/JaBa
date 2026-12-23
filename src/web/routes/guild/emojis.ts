import { Guild, GuildEmoji, GuildPremiumTier, PermissionFlagsBits } from "discord.js";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { logAction } from "../../audit.js";
import { getActor } from "../../member.js";
import { fail, isOwner, send } from "../../utils.js";

const MAX_SIZE = 256 * 1024;
const NAME = /^\w{2,32}$/;
const NAME_ERROR = "The name must be 2-32 letters, numbers or underscores, in English";
const TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
/** How many emojis of each kind a server can have, by its boost level */
const SLOTS: Record<GuildPremiumTier, number> = { 0: 50, 1: 100, 2: 150, 3: 250 };
const MORE_SLOTS = 200;

const { CreateGuildExpressions, ManageGuildExpressions } = PermissionFlagsBits;

const canCreate = (guild: Guild) =>
	!!guild.members.me?.permissions.any([CreateGuildExpressions, ManageGuildExpressions]);

/** Without Manage Expressions the bot can only change emojis it added itself */
const canEdit = (emoji: GuildEmoji) => {
	const me = emoji.guild.members.me;

	return (
		!emoji.managed &&
		!!me &&
		(me.permissions.has(ManageGuildExpressions) ||
			(me.permissions.has(CreateGuildExpressions) && emoji.author?.id === me.id))
	);
};

const requireExpressions = async (req: FastifyRequest, reply: FastifyReply) => {
	if (isOwner(req.session.user!.id)) return;

	const member = await getActor(req);
	if (!member?.permissions.has(ManageGuildExpressions))
		return fail(reply, 403, "You need the Manage Expressions permission");
};

const getEmoji = async (req: FastifyRequest, reply: FastifyReply) => {
	const { emojiId } = req.params as { emojiId: string };
	// The bot doesn't get emoji events, so the cache can be old
	const emojis = await req.guild.emojis.fetch();
	const emoji = emojis.get(emojiId);

	if (!emoji) fail(reply, 404, "Emoji not found");
	else if (!canEdit(emoji)) fail(reply, 403, "The bot needs the Manage Expressions permission to change this emoji");
	else return emoji;

	return null;
};

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Discord didn't accept this emoji");

export default async function emojisRoutes(fastify: FastifyInstance) {
	fastify.get("/emojis", async (req, reply) => {
		const guild = req.guild;
		const [emojis, member] = await Promise.all([guild.emojis.fetch(), getActor(req)]);
		const allowed = isOwner(req.session.user!.id) || !!member?.permissions.has(ManageGuildExpressions);

		return send(reply, {
			emojis: [...emojis.values()]
				.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""))
				.map(emoji => ({
					id: emoji.id,
					name: emoji.name,
					animated: !!emoji.animated,
					url: emoji.imageURL({ size: 128 }),
					author: emoji.author?.displayName ?? null,
					editable: allowed && canEdit(emoji),
				})),
			slots: Math.max(
				SLOTS[guild.premiumTier],
				(guild.features as string[]).includes("MORE_EMOJI") ? MORE_SLOTS : 0,
			),
			canAdd: allowed && canCreate(guild),
		});
	});

	fastify.post("/emojis", { preHandler: requireExpressions }, async (req, reply) => {
		if (!canCreate(req.guild)) return fail(reply, 403, "The bot needs the Create Expressions permission");

		const file = await req.file({ limits: { fileSize: MAX_SIZE } });
		if (!file) return fail(reply, 400, "Choose a file");

		const { name } = req.query as { name?: string };
		const valid = NAME.test(name ?? "");
		if (!valid || !TYPES.includes(file.mimetype)) {
			file.file.resume();
			return fail(reply, 400, valid ? "Supported formats: PNG, JPG, GIF, WebP" : NAME_ERROR);
		}

		const data = await file.toBuffer().catch(() => null);
		if (!data) return fail(reply, 413, "The file can be up to 256 KB");

		try {
			const emoji = await req.guild.emojis.create({
				name: name!,
				attachment: data,
				reason: `Added by ${req.session.user!.username} via dashboard`,
			});

			await logAction(req, req.guild.id, { action: "emoji.create", target: { id: emoji.id, name: name! } });

			return send(reply, { ok: true }, 201);
		} catch (error) {
			return fail(reply, 400, errorText(error));
		}
	});

	fastify.patch("/emojis/:emojiId", { preHandler: requireExpressions }, async (req, reply) => {
		const name = (req.body as { name?: unknown } | undefined)?.name;
		if (typeof name !== "string" || !NAME.test(name)) return fail(reply, 400, NAME_ERROR);

		const emoji = await getEmoji(req, reply);
		if (!emoji) return;

		const before = emoji.name;
		try {
			await emoji.edit({ name, reason: `Renamed by ${req.session.user!.username} via dashboard` });
		} catch (error) {
			return fail(reply, 400, errorText(error));
		}

		await logAction(req, req.guild.id, {
			action: "emoji.rename",
			target: { id: emoji.id, name },
			details: { before, after: name },
		});

		return send(reply, { ok: true });
	});

	fastify.delete("/emojis/:emojiId", { preHandler: requireExpressions }, async (req, reply) => {
		const emoji = await getEmoji(req, reply);
		if (!emoji) return;

		try {
			await emoji.delete(`Deleted by ${req.session.user!.username} via dashboard`);
		} catch (error) {
			return fail(reply, 400, errorText(error));
		}

		await logAction(req, req.guild.id, {
			action: "emoji.delete",
			target: { id: emoji.id, name: emoji.name ?? emoji.id },
		});

		return send(reply, { ok: true });
	});
}
