import { findChannel, parseMessage } from "@/helpers/messages/dashboard-messages.js";
import { isSelfRole } from "@/helpers/messages/role-buttons.js";
import { isTimeZone } from "@/helpers/repeat.js";
import ScheduledMessageModel, { IScheduledMessageSchema, REPEATS } from "@/models/ScheduledMessageModel.js";
import { Guild } from "discord.js";
import { FastifyInstance, FastifyRequest } from "fastify";
import { Types } from "mongoose";
import { getActor, logAction } from "../../audit.js";
import { MAX_FILES, MAX_FILES_SIZE, MessageFile, readMessageForm, SIZE_ERROR } from "../../message-form.js";
import { getAssignableRoles } from "../../roles.js";
import { fail, send } from "../../utils.js";

const MAX_SCHEDULED = 20;
const MAX_DELAY = 365 * 24 * 60 * 60 * 1000;

const IMAGE_TYPES: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	avif: "image/avif",
};

type StoredFile = IScheduledMessageSchema["files"][number];

const serialize = (entry: IScheduledMessageSchema) => ({
	id: entry._id.toString(),
	channelId: entry.channelId,
	author: entry.author.name,
	sendAt: entry.sendAt.getTime(),
	repeat: entry.repeat,
	failed: entry.failed,
	error: entry.error,
	...entry.message,
	files: entry.files.map(({ key, name, size }) => ({
		id: key,
		name,
		size,
		url: `/api/guilds/${entry.guildId}/messages/scheduled/${entry._id}/files/${encodeURIComponent(key)}`,
	})),
});

const parseSchedule = (guild: Guild, payload: Record<string, unknown>, files: StoredFile[]) => {
	if (files.length > MAX_FILES) return `Up to ${MAX_FILES} files per message`;
	if (files.reduce((sum, f) => sum + f.size, 0) > MAX_FILES_SIZE) return SIZE_ERROR;

	const channel = findChannel(guild, payload.channelId, files.length > 0);
	if (typeof channel === "string") return channel;

	const { sendAt } = payload;
	const now = Date.now();
	if (typeof sendAt !== "number" || !(sendAt > now && sendAt <= now + MAX_DELAY))
		return "Pick a time in the future, up to a year ahead";

	const message = parseMessage(
		guild,
		payload,
		files.map(f => f.key),
	);
	if (typeof message === "string") return message;

	return {
		channelId: channel.id,
		message,
		files,
		sendAt: new Date(sendAt),
		repeat: REPEATS.find(r => r === payload.repeat) ?? null,
		timeZone: isTimeZone(payload.timeZone) ? payload.timeZone : "UTC",
		failed: false,
		error: null,
	};
};

const toStored = (files: MessageFile[]): StoredFile[] => files.map(file => ({ ...file, size: file.data.length }));

const getEntry = (req: FastifyRequest) => {
	const { entryId } = req.params as { entryId: string };

	return Types.ObjectId.isValid(entryId)
		? ScheduledMessageModel.findOne({ _id: entryId, guildId: req.guild.id })
		: null;
};

export default async function scheduledRoutes(fastify: FastifyInstance) {
	fastify.get("/messages/scheduled", async (req, reply) => {
		const items = await ScheduledMessageModel.find({ guildId: req.guild.id })
			.select("-files.data")
			.sort({ sendAt: 1 })
			.lean<IScheduledMessageSchema[]>();

		return send(reply, {
			items: items.map(serialize),
			max: MAX_SCHEDULED,
			roles: getAssignableRoles(req.guild).filter(({ id }) => isSelfRole(req.guild.roles.cache.get(id))),
		});
	});

	fastify.get("/messages/scheduled/:entryId/files/:key", async (req, reply) => {
		const { key } = req.params as { key: string };
		const file = (await getEntry(req))?.files.find(f => f.key === key);

		// Only images, an uploaded page would run on the dashboard's domain
		const type = file && IMAGE_TYPES[file.name.split(".").pop()!.toLowerCase()];
		if (!type) return fail(reply, 404, "Image not found");

		return reply.type(type).header("X-Content-Type-Options", "nosniff").send(Buffer.from(file.data));
	});

	fastify.post("/messages/scheduled", async (req, reply) => {
		const form = await readMessageForm(req);
		if (typeof form === "string") return fail(reply, 400, form);

		if ((await ScheduledMessageModel.countDocuments({ guildId: req.guild.id })) >= MAX_SCHEDULED)
			return fail(reply, 400, `Up to ${MAX_SCHEDULED} messages can be scheduled`);

		const input = parseSchedule(req.guild, form.payload, toStored(form.files));
		if (typeof input === "string") return fail(reply, 400, input);

		const entry = await ScheduledMessageModel.create({ ...input, guildId: req.guild.id, author: getActor(req) });
		await logAction(req, req.guild.id, {
			action: "message.schedule",
			details: { channelId: entry.channelId, sendAt: entry.sendAt.getTime(), repeat: entry.repeat },
		});

		return send(reply, { id: entry._id.toString() }, 201);
	});

	fastify.put("/messages/scheduled/:entryId", async (req, reply) => {
		// The form goes first, a reply sent before the upload is read can get lost
		const form = await readMessageForm(req);
		if (typeof form === "string") return fail(reply, 400, form);

		const entry = await getEntry(req);
		if (!entry) return fail(reply, 404, "This message was already sent or deleted");

		const keep = Array.isArray(form.payload.keep) ? form.payload.keep : [];
		const kept = entry.files
			.filter(f => keep.includes(f.key))
			.map(({ key, name, size, data }) => ({ key, name, size, data }));

		const input = parseSchedule(req.guild, form.payload, [...kept, ...toStored(form.files)]);
		if (typeof input === "string") return fail(reply, 400, input);

		// It could be sent while the form was open or uploading
		const updated = await ScheduledMessageModel.updateOne(
			{ _id: entry._id, sendAt: entry.sendAt, failed: entry.failed },
			{ ...input, author: getActor(req) },
		);
		if (!updated.matchedCount) return fail(reply, 409, "This message was just sent or changed, open it again");

		await logAction(req, req.guild.id, {
			action: "message.reschedule",
			details: { channelId: input.channelId, sendAt: input.sendAt.getTime(), repeat: input.repeat },
		});

		return send(reply, { id: entry._id.toString() });
	});

	fastify.delete("/messages/scheduled/:entryId", async (req, reply) => {
		const entry = await getEntry(req);
		if (!entry) return fail(reply, 404, "This message was already sent or deleted");

		const { deletedCount } = await ScheduledMessageModel.deleteOne({ _id: entry._id });
		if (!deletedCount) return fail(reply, 404, "This message was already sent or deleted");

		await logAction(req, req.guild.id, {
			action: "message.unschedule",
			details: { channelId: entry.channelId },
		});

		return send(reply, { ok: true });
	});
}
