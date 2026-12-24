import {
	buildMessage,
	describeDiscordError,
	getMentions,
	parseMessage,
	sendDashboardMessage,
} from "@/helpers/messages/dashboard-messages.js";
import { readButtons, readContainer, SentFile } from "@/helpers/messages/message-blocks.js";
import AuditLogModel from "@/models/AuditLogModel.js";
import useClient from "@/utils/use-client.js";
import { Message, MessageFlags, PermissionsBitField } from "discord.js";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { getActor, logAction } from "../../audit.js";
import { getSendableChannel } from "../../channels.js";
import {
	downloadFiles,
	MAX_FILES,
	MAX_FILES_SIZE,
	MessageFile,
	readMessageForm,
	SIZE_ERROR,
} from "../../message-form.js";
import { fail, send } from "../../utils.js";

const readMessage = (message: Message<true>) => {
	if (message.flags.has(MessageFlags.IsComponentsV2)) {
		const container = readContainer(message.components);
		return container && { plain: false, content: "", buttons: [], ...container };
	}

	const row = message.components[0]?.toJSON();
	const buttons = row ? readButtons(row) : [];
	if (!buttons || message.components.length > 1) return null;

	return {
		plain: true,
		content: message.content,
		buttons,
		blocks: [],
		color: null,
		files: message.attachments.map(({ id, name, url, size }): SentFile => ({ id, name, url, size })),
	};
};

/** Only messages sent from the dashboard, others like the mod log or giveaways aren't meant to be rewritten */
const getSentMessage = async (req: FastifyRequest, reply: FastifyReply) => {
	const { channelId, messageId } = req.params as { channelId: string; messageId: string };

	const url = `https://discord.com/channels/${req.guild.id}/${channelId}/${messageId}`;
	const isSent = await AuditLogModel.exists({
		guildId: req.guild.id,
		action: "message.send",
		"details.messageUrl": url,
	});
	if (!isSent) {
		fail(reply, 404, "Only messages sent from this page can be edited");
		return null;
	}

	const channel = getSendableChannel(req.guild, channelId, [PermissionsBitField.Flags.ReadMessageHistory]);
	if (!channel) {
		fail(reply, 400, "The bot can't open this channel");
		return null;
	}

	const message = await channel.messages.fetch({ message: messageId, force: true }).catch(() => null);
	if (message?.author.id !== useClient().user.id) {
		fail(reply, 404, "This message was deleted");
		return null;
	}

	const current = readMessage(message);
	if (!current) {
		fail(reply, 400, "This message can't be edited here");
		return null;
	}

	return { message, channel, current };
};

export default async function messagesRoutes(fastify: FastifyInstance) {
	fastify.post("/messages", async (req, reply) => {
		const form = await readMessageForm(req);
		if (typeof form === "string") return fail(reply, 400, form);

		const { payload, files } = form;
		const message = await sendDashboardMessage(req.guild, getActor(req), payload.channelId, payload, files);
		if (typeof message === "string") return fail(reply, 400, message);

		return send(reply, { url: message.url });
	});

	fastify.get("/messages/:channelId/:messageId", async (req, reply) => {
		const sent = await getSentMessage(req, reply);
		if (!sent) return reply;

		return send(reply, { url: sent.message.url, channelId: sent.channel.id, ...sent.current });
	});

	fastify.patch("/messages/:channelId/:messageId", async (req, reply) => {
		// The form goes first, a reply sent before the upload is read can get lost
		const form = await readMessageForm(req);
		if (typeof form === "string") return fail(reply, 400, form);

		const sent = await getSentMessage(req, reply);
		if (!sent) return reply;

		const { payload, files } = form;
		const { message, channel, current } = sent;
		const keep = Array.isArray(payload.keep) ? payload.keep : [];
		const kept = current.files.filter(f => keep.includes(f.id));

		if (files.length + kept.length > MAX_FILES) return fail(reply, 400, `Up to ${MAX_FILES} files per message`);
		if (files.length && !getSendableChannel(req.guild, channel.id, [PermissionsBitField.Flags.AttachFiles]))
			return fail(reply, 400, "The bot can't send files in this channel");

		let uploads: MessageFile[] = files;
		if (!current.plain) {
			// File and gallery components need attachment:// names, so the kept files are uploaded again
			const downloaded = await downloadFiles(kept);
			if (typeof downloaded === "string") return fail(reply, 400, downloaded);

			uploads = [...downloaded, ...files];
			if (uploads.reduce((sum, f) => sum + f.data.length, 0) > MAX_FILES_SIZE)
				return fail(reply, 400, SIZE_ERROR);
		}

		const parsed = parseMessage(req.guild, { ...payload, plain: current.plain }, [
			...kept.map(f => f.id),
			...files.map(f => f.key),
		]);
		if (typeof parsed === "string") return fail(reply, 400, parsed);

		const allowedMentions = await getMentions(req.guild, channel, req.session.user!.id, parsed.mentions);

		try {
			await message.edit({
				...buildMessage(parsed, uploads),
				attachments: current.plain ? kept.map(({ id }) => ({ id })) : [],
				allowedMentions,
			});
		} catch (error) {
			return fail(reply, 400, describeDiscordError(error));
		}

		await logAction(req, req.guild.id, {
			action: "message.edit",
			details: { channelId: channel.id, messageUrl: message.url },
		});

		return send(reply, { url: message.url });
	});
}
