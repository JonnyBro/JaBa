import {
	Block,
	buildButtonRow,
	buildContainer,
	buildFile,
	MessageButton,
	parseBlocks,
	parseButtons,
	parseColor,
	resolveFiles,
} from "@/helpers/messages/message-blocks.js";
import { isSelfRole } from "@/helpers/messages/role-buttons.js";
import { AuditActor, writeAudit } from "@/web/audit.js";
import { getSendableChannel } from "@/web/channels.js";
import { MessageFile, uniqueNames } from "@/web/message-form.js";
import {
	DiscordAPIError,
	Guild,
	GuildTextBasedChannel,
	MessageFlags,
	MessageMentionOptions,
	PermissionsBitField,
} from "discord.js";

const MAX_CONTENT = 2000;

export type DashboardMessage = {
	plain: boolean;
	content: string;
	buttons: MessageButton[];
	blocks: Block[];
	color: string | null;
	mentions: boolean;
};

/** Returns a string with the reason if the message can't be sent */
export const parseMessage = (
	guild: Guild,
	raw: Record<string, unknown>,
	fileKeys: string[],
): DashboardMessage | string => {
	const isRole = (id: string) => isSelfRole(guild.roles.cache.get(id));
	const mentions = raw.mentions === true;

	if (raw.plain !== true) {
		const blocks = parseBlocks(raw.blocks, fileKeys, isRole);
		if (typeof blocks === "string") return blocks;

		const color = parseColor(raw.color) === null ? null : String(raw.color);
		return { plain: false, content: "", buttons: [], blocks, color, mentions };
	}

	const content = typeof raw.content === "string" ? raw.content.trim() : "";
	if (content.length > MAX_CONTENT) return `The text is longer than ${MAX_CONTENT} characters`;
	if (!content && !fileKeys.length) return "Add some text or a file";

	const hasButtons = Array.isArray(raw.buttons) && raw.buttons.length > 0;
	const buttons = hasButtons ? parseButtons(raw.buttons, isRole) : [];
	if (typeof buttons === "string") return buttons;

	return { plain: true, content, buttons, blocks: [], color: null, mentions };
};

export const buildMessage = (message: DashboardMessage, uploads: MessageFile[]) => {
	const names = uniqueNames(uploads);
	const files = uploads.map(({ key, data }) => ({ attachment: data, name: names.get(key)! }));

	if (message.plain)
		return {
			content: message.content,
			components: message.buttons.length ? [buildButtonRow(message.buttons)] : [],
			files,
		};

	const { blocks, rest } = resolveFiles(message.blocks, names);
	const container = buildContainer(blocks, parseColor(message.color));
	if (rest.length) container.addFileComponents(rest.map(buildFile));

	return { components: [container], files };
};

export const getMentions = async (
	guild: Guild,
	channel: GuildTextBasedChannel,
	userId: string,
	allowed: boolean,
): Promise<MessageMentionOptions> => {
	if (!allowed) return { parse: [] };

	// @everyone only works for those who could ping it themselves
	const actor = await guild.members.fetch(userId).catch(() => null);
	const canPingEveryone = !!actor?.permissionsIn(channel.id).has(PermissionsBitField.Flags.MentionEveryone);

	return { parse: ["users", "roles", ...(canPingEveryone ? ["everyone" as const] : [])] };
};

export const describeDiscordError = (error: unknown) => {
	if (!(error instanceof DiscordAPIError)) throw error;

	return `Discord didn't accept the message: ${error.message}`;
};

export const findChannel = (guild: Guild, channelId: unknown, hasFiles: boolean) =>
	getSendableChannel(guild, channelId, hasFiles ? [PermissionsBitField.Flags.AttachFiles] : []) ??
	`The bot can't send ${hasFiles ? "files" : "messages"} in this channel`;

/** Returns the sent message or a string with the reason it wasn't sent */
export const sendDashboardMessage = async (
	guild: Guild,
	actor: AuditActor,
	channelId: unknown,
	raw: Record<string, unknown>,
	files: MessageFile[],
) => {
	const channel = findChannel(guild, channelId, files.length > 0);
	if (typeof channel === "string") return channel;

	const parsed = parseMessage(
		guild,
		raw,
		files.map(f => f.key),
	);
	if (typeof parsed === "string") return parsed;

	const allowedMentions = await getMentions(guild, channel, actor.id, parsed.mentions);

	try {
		const message = await channel.send({
			...buildMessage(parsed, files),
			flags: parsed.plain ? undefined : MessageFlags.IsComponentsV2,
			allowedMentions,
		});

		// Messages without this entry can't be edited from the dashboard
		await writeAudit(guild.id, actor, {
			action: "message.send",
			details: { channelId: channel.id, messageUrl: message.url, plain: parsed.plain, files: files.length },
		});

		return message;
	} catch (error) {
		return describeDiscordError(error);
	}
};
