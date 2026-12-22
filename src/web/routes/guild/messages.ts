import {
	buildButtonRow,
	buildContainer,
	buildFile,
	parseBlocks,
	parseButtons,
	parseColor,
	readButtons,
	readContainer,
	resolveFiles,
	SentFile,
} from "@/helpers/message-blocks.js";
import AuditLogModel from "@/models/AuditLogModel.js";
import useClient from "@/utils/use-client.js";
import {
	DiscordAPIError,
	GuildTextBasedChannel,
	Message,
	MessageFlags,
	MessageMentionOptions,
	PermissionsBitField,
} from "discord.js";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { logAction } from "../../audit.js";
import { getSendableChannel } from "../../channels.js";
import {
	downloadFiles,
	MAX_FILES,
	MAX_FILES_SIZE,
	MessageFile,
	readMessageForm,
	SIZE_ERROR,
	uniqueNames,
} from "../../message-form.js";
import { fail, send } from "../../utils.js";

const MAX_CONTENT = 2000;

const getMentions = async (
	req: FastifyRequest,
	channel: GuildTextBasedChannel,
	allowed: unknown,
): Promise<MessageMentionOptions> => {
	if (allowed !== true) return { parse: [] };

	// @everyone only works for those who could ping it themselves
	const actor = await req.guild.members.fetch(req.session.user!.id).catch(() => null);
	const canPingEveryone = !!actor?.permissionsIn(channel.id).has(PermissionsBitField.Flags.MentionEveryone);

	return { parse: ["users", "roles", ...(canPingEveryone ? ["everyone" as const] : [])] };
};

const toUploads = (files: MessageFile[], names: Map<string, string>) =>
	files.map(({ key, data }) => ({ attachment: data, name: names.get(key)! }));

const buildPlain = (payload: Record<string, unknown>, files: MessageFile[], kept: SentFile[] = []) => {
	const content = typeof payload.content === "string" ? payload.content.trim() : "";
	if (content.length > MAX_CONTENT) return `The text is longer than ${MAX_CONTENT} characters`;
	if (!content && !files.length && !kept.length) return "Add some text or a file";

	const hasButtons = Array.isArray(payload.buttons) && payload.buttons.length > 0;
	const buttons = hasButtons ? parseButtons(payload.buttons) : [];
	if (typeof buttons === "string") return buttons;

	const names = uniqueNames(files);

	return {
		content,
		components: buttons.length ? [buildButtonRow(buttons)] : [],
		files: toUploads(files, names),
	};
};

const buildBlocks = (payload: Record<string, unknown>, files: MessageFile[]) => {
	const parsed = parseBlocks(
		payload.blocks,
		files.map(f => f.key),
	);
	if (typeof parsed === "string") return parsed;

	const names = uniqueNames(files);
	const { blocks, rest } = resolveFiles(parsed, names);
	const container = buildContainer(blocks, parseColor(payload.color));
	if (rest.length) container.addFileComponents(rest.map(buildFile));

	return {
		components: [container],
		files: toUploads(files, names),
	};
};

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

const failDiscord = (reply: FastifyReply, error: unknown) => {
	if (!(error instanceof DiscordAPIError)) throw error;

	return fail(reply, 400, `Discord didn't accept the message: ${error.message}`);
};

export default async function messagesRoutes(fastify: FastifyInstance) {
	fastify.post("/messages", async (req, reply) => {
		const form = await readMessageForm(req);
		if (typeof form === "string") return fail(reply, 400, form);

		const { payload, files } = form;
		const channel = getSendableChannel(
			req.guild,
			payload.channelId,
			files.length ? [PermissionsBitField.Flags.AttachFiles] : [],
		);
		if (!channel)
			return fail(reply, 400, `The bot can't send ${files.length ? "files" : "messages"} in this channel`);

		const plain = payload.plain === true;
		const body = plain ? buildPlain(payload, files) : buildBlocks(payload, files);
		if (typeof body === "string") return fail(reply, 400, body);

		const allowedMentions = await getMentions(req, channel, payload.mentions);

		try {
			const message = await channel.send({
				...body,
				flags: plain ? undefined : MessageFlags.IsComponentsV2,
				allowedMentions,
			});

			await logAction(req, req.guild.id, {
				action: "message.send",
				details: { channelId: channel.id, messageUrl: message.url, plain, files: files.length },
			});

			return send(reply, { url: message.url });
		} catch (error) {
			return failDiscord(reply, error);
		}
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

		let body;
		if (current.plain) body = buildPlain(payload, files, kept);
		else {
			// File and gallery components need attachment:// names, so the kept files are uploaded again
			const downloaded = await downloadFiles(kept);
			if (typeof downloaded === "string") return fail(reply, 400, downloaded);

			const all = [...downloaded, ...files];
			if (all.reduce((sum, f) => sum + f.data.length, 0) > MAX_FILES_SIZE) return fail(reply, 400, SIZE_ERROR);

			body = buildBlocks(payload, all);
		}
		if (typeof body === "string") return fail(reply, 400, body);

		const allowedMentions = await getMentions(req, channel, payload.mentions);

		try {
			await message.edit({
				...body,
				attachments: current.plain ? kept.map(({ id }) => ({ id })) : [],
				allowedMentions,
			});
		} catch (error) {
			return failDiscord(reply, error);
		}

		await logAction(req, req.guild.id, {
			action: "message.edit",
			details: { channelId: channel.id, messageUrl: message.url },
		});

		return send(reply, { url: message.url });
	});
}
