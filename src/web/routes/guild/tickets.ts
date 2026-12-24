import {
	buildTicketPanel,
	closeTicket,
	getTicket,
	getTicketSettings,
	reopenTicket,
} from "@/helpers/community/tickets.js";
import { TicketSettings } from "@/models/GuildModel.js";
import TicketModel from "@/models/TicketModel.js";
import useClient from "@/utils/use-client.js";
import { DiscordAPIError, PermissionsBitField, RESTJSONErrorCodes } from "discord.js";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { logAction } from "../../audit.js";
import { getSendableChannel } from "../../channels.js";
import { getPeople } from "../../people.js";
import { fail, send } from "../../utils.js";

const MAX_TEXT = 4000;
const MAX_LABEL = 80;
const MAX_SUPPORT_ROLES = 5;
const MAX_REASON = 500;
const LIST_LIMIT = 50;

const getRecord = async (req: FastifyRequest, reply: FastifyReply) => {
	const { threadId } = req.params as { threadId: string };
	const record = await TicketModel.findOne({ guildId: req.guild.id, threadId }).lean();
	if (!record) fail(reply, 404, "Ticket not found");

	return record;
};

/** Null when the thread was deleted in Discord. Other errors, like missing access, go up */
const getThread = async (threadId: string) => {
	const channel = await useClient()
		.channels.fetch(threadId)
		.catch(error => {
			if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownChannel) return null;
			throw error;
		});

	return (await getTicket(channel))?.thread ?? null;
};

const serialize = (settings: TicketSettings) => ({
	supportRoles: [...settings.supportRoles],
	logChannel: settings.logChannel,
	transcriptDm: settings.transcriptDm,
});

export default async function ticketsRoutes(fastify: FastifyInstance) {
	fastify.get("/tickets", async (req, reply) => {
		const guild = req.guild;
		const roles = guild.roles.cache
			.filter(role => role.id !== guild.id && !role.managed)
			.sort((a, b) => b.position - a.position)
			.map(role => ({ id: role.id, name: role.name, color: role.hexColor }));

		return send(reply, { settings: serialize(await getTicketSettings(guild.id)), roles });
	});

	fastify.put("/tickets/settings", async (req, reply) => {
		const guild = req.guild;
		const body = (req.body ?? {}) as Record<string, unknown>;

		const input = Array.isArray(body.supportRoles) ? body.supportRoles : [];
		const supportRoles = [
			...new Set(
				input.filter(
					(id): id is string => typeof id === "string" && id !== guild.id && guild.roles.cache.has(id),
				),
			),
		];
		if (supportRoles.length > MAX_SUPPORT_ROLES)
			return fail(reply, 400, `There can be up to ${MAX_SUPPORT_ROLES} support roles`);

		let logChannel: string | null = null;
		if (body.logChannel) {
			const channel = getSendableChannel(guild, body.logChannel, [PermissionsBitField.Flags.AttachFiles]);
			if (!channel) return fail(reply, 400, "The bot can't send files in the log channel");

			logChannel = channel.id;
		}

		const guildData = await useClient().getGuildData(guild.id);
		const before = serialize(guildData.plugins.tickets);

		guildData.set("plugins.tickets", { supportRoles, logChannel, transcriptDm: body.transcriptDm === true });
		await guildData.save();

		const after = serialize(guildData.plugins.tickets);
		await logAction(req, guild.id, { action: "tickets.settings", details: { before, after } });

		return send(reply, after);
	});

	fastify.post("/tickets/panel", async (req, reply) => {
		const body = (req.body ?? {}) as { channelId?: unknown; text?: unknown; label?: unknown; emoji?: unknown };
		const text = typeof body.text === "string" ? body.text.trim() : "";
		const label = typeof body.label === "string" ? body.label.trim() : "";
		const emoji = typeof body.emoji === "string" ? body.emoji.trim() : null;

		if (!text || text.length > MAX_TEXT) return fail(reply, 400, `Text must be 1-${MAX_TEXT} characters`);
		if (!label || label.length > MAX_LABEL) return fail(reply, 400, `Label must be 1-${MAX_LABEL} characters`);

		const channel = getSendableChannel(req.guild, body.channelId, [
			PermissionsBitField.Flags.CreatePrivateThreads,
			PermissionsBitField.Flags.SendMessagesInThreads,
		]);
		if (!channel) return fail(reply, 400, "The bot can't send messages or create threads in this channel");

		const message = await channel.send(buildTicketPanel(text, label, emoji));

		await logAction(req, req.guild.id, {
			action: "tickets.panel",
			details: { channelId: channel.id, messageUrl: message.url },
		});

		return send(reply, { url: message.url });
	});

	fastify.get("/tickets/list", async (req, reply) => {
		const closed = (req.query as { closed?: string }).closed === "true";
		const tickets = await TicketModel.find({ guildId: req.guild.id, closedAt: closed ? { $ne: null } : null })
			.sort(closed ? { closedAt: -1 } : { createdAt: -1 })
			.limit(LIST_LIMIT)
			.lean();
		const people = await getPeople(
			req.guild,
			tickets.flatMap(ticket => [ticket.authorId, ticket.closedBy]),
		);

		return send(
			reply,
			tickets.map(ticket => ({
				id: ticket.threadId,
				subject: ticket.subject,
				author: people.get(ticket.authorId)!,
				createdAt: ticket.createdAt.getTime(),
				closedAt: ticket.closedAt?.getTime() ?? null,
				closedBy: ticket.closedBy ? people.get(ticket.closedBy)!.name : null,
				url: `https://discord.com/channels/${req.guild.id}/${ticket.threadId}`,
			})),
		);
	});

	fastify.post("/tickets/:threadId/close", async (req, reply) => {
		const record = await getRecord(req, reply);
		if (!record) return;

		const input = (req.body as { reason?: unknown } | undefined)?.reason;
		const reason = typeof input === "string" ? input.trim() : "";
		if (reason.length > MAX_REASON) return fail(reply, 400, `The reason can be up to ${MAX_REASON} characters`);

		const user = await useClient().users.fetch(req.session.user!.id);
		const thread = await getThread(record.threadId);

		if (thread?.locked) return fail(reply, 400, "This ticket is already closed");
		if (thread) await closeTicket(thread, user, reason || null);
		// Nothing to close in Discord anymore, but the ticket would stay in the list forever
		else await TicketModel.updateOne({ threadId: record.threadId }, { closedAt: new Date(), closedBy: user.id });

		await logAction(req, req.guild.id, {
			action: "tickets.close",
			target: { id: record.threadId, name: record.subject },
			details: reason ? { reason } : undefined,
		});

		return send(reply, { ok: true });
	});

	fastify.post("/tickets/:threadId/reopen", async (req, reply) => {
		const record = await getRecord(req, reply);
		if (!record) return;

		const thread = await getThread(record.threadId);
		if (!thread) return fail(reply, 404, "The thread of this ticket was deleted in Discord");
		if (!thread.locked && !thread.archived) return fail(reply, 400, "This ticket isn't closed");

		await reopenTicket(thread, await useClient().users.fetch(req.session.user!.id));

		await logAction(req, req.guild.id, {
			action: "tickets.reopen",
			target: { id: record.threadId, name: record.subject },
		});

		return send(reply, { ok: true });
	});
}
