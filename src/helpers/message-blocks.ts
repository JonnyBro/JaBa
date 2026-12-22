import { createContainer, createSeparator, createText } from "@/utils/create-container.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	FileBuilder,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	SectionBuilder,
	SeparatorSpacingSize,
	ThumbnailBuilder,
	TopLevelComponent,
} from "discord.js";

const MAX_COMPONENTS = 40;
const MAX_TEXT = 4000;
const MAX_GALLERY_ITEMS = 10;
const MAX_BUTTONS = 5;
const MAX_BUTTON_LABEL = 80;

const ATTACHMENT = "attachment://";

export type LinkButton = { label: string; url: string };

export type Block =
	| { type: "text"; content: string }
	| { type: "separator"; divider: boolean; large: boolean }
	| { type: "gallery"; urls: string[] }
	| { type: "buttons"; buttons: LinkButton[] };

const isUrl = (value: unknown): value is string => {
	if (typeof value !== "string") return false;

	try {
		return ["http:", "https:"].includes(new URL(value).protocol);
	} catch {
		return false;
	}
};

export const parseButtons = (input: unknown): LinkButton[] | string => {
	const buttons = Array.isArray(input) ? (input as Record<string, unknown>[]) : [];
	const valid = buttons.every(
		b => typeof b?.label === "string" && b.label.trim() && b.label.length <= MAX_BUTTON_LABEL && isUrl(b.url),
	);
	if (!buttons.length || buttons.length > MAX_BUTTONS || !valid)
		return `A button row needs 1-${MAX_BUTTONS} buttons with a label and a link`;

	return buttons.map(b => ({ label: String(b.label).trim(), url: String(b.url) }));
};

/** Galleries can point to uploaded files as attachment://<key>, the ones no gallery uses become file components */
export const parseBlocks = (input: unknown, fileKeys: string[] = []): Block[] | string => {
	if (!Array.isArray(input) || (!input.length && !fileKeys.length)) return "Add at least one block";

	const unusedFiles = new Set(fileKeys);
	const isImage = (value: unknown): value is string =>
		isUrl(value) ||
		(typeof value === "string" &&
			value.startsWith(ATTACHMENT) &&
			fileKeys.includes(value.slice(ATTACHMENT.length)));

	const blocks: Block[] = [];
	let textLength = 0;
	let components = 1;

	for (const raw of input as Record<string, unknown>[])
		if (raw?.type === "text") {
			const content = typeof raw.content === "string" ? raw.content.trim() : "";
			if (!content) return "Text blocks can't be empty";

			textLength += content.length;
			components += 1;
			blocks.push({ type: "text", content });
		} else if (raw?.type === "separator") {
			components += 1;
			blocks.push({ type: "separator", divider: raw.divider !== false, large: raw.large === true });
		} else if (raw?.type === "gallery") {
			const urls = Array.isArray(raw.urls) ? raw.urls : [];
			if (!urls.length || urls.length > MAX_GALLERY_ITEMS || !urls.every(isImage))
				return `A gallery needs 1-${MAX_GALLERY_ITEMS} image links`;

			urls.forEach(url => unusedFiles.delete(url.slice(ATTACHMENT.length)));
			components += 1 + urls.length;
			blocks.push({ type: "gallery", urls });
		} else if (raw?.type === "buttons") {
			const buttons = parseButtons(raw.buttons);
			if (typeof buttons === "string") return buttons;

			components += 1 + buttons.length;
			blocks.push({ type: "buttons", buttons });
		} else return "Unknown block type";

	if (textLength > MAX_TEXT) return `The text is longer than ${MAX_TEXT} characters`;
	if (components + unusedFiles.size > MAX_COMPONENTS) return `The message has more than ${MAX_COMPONENTS} components`;

	return blocks;
};

export const parseColor = (value: unknown) => {
	if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) return null;

	return parseInt(value.slice(1), 16);
};

export const buildButtonRow = (buttons: LinkButton[]) =>
	new ActionRowBuilder<ButtonBuilder>().addComponents(
		buttons.map(b => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(b.label).setURL(b.url)),
	);

/** With a thumbnail, the first text block becomes a section with the image on its right */
export const buildContainer = (blocks: Block[], color: number | null, thumbnail?: string | null) => {
	const container = createContainer();
	let thumbnailUsed = !thumbnail;

	if (color === null) container.clearAccentColor();
	else container.setAccentColor(color);

	for (const block of blocks) {
		if (block.type === "text" && !thumbnailUsed) {
			container.addSectionComponents(
				new SectionBuilder()
					.addTextDisplayComponents(createText(block.content))
					.setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbnail!)),
			);
			thumbnailUsed = true;
		} else if (block.type === "text") container.addTextDisplayComponents(createText(block.content));

		if (block.type === "separator")
			container.addSeparatorComponents(
				createSeparator(block.divider, block.large ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small),
			);

		if (block.type === "gallery")
			container.addMediaGalleryComponents(
				new MediaGalleryBuilder().addItems(block.urls.map(url => new MediaGalleryItemBuilder().setURL(url))),
			);

		if (block.type === "buttons") container.addActionRowComponents(buildButtonRow(block.buttons));
	}

	return container;
};

/** Swaps {name} placeholders in texts and button labels, unknown ones are left as typed */
export const fillBlocks = (blocks: Block[], vars: Record<string, string>): Block[] => {
	const fill = (text: string) => text.replace(/\{(\w+)\}/g, (match, name: string) => vars[name] ?? match);

	return blocks.map(block => {
		if (block.type === "text") return { ...block, content: fill(block.content) };
		if (block.type === "buttons")
			return { ...block, buttons: block.buttons.map(b => ({ ...b, label: fill(b.label) })) };

		return block;
	});
};

/** Points galleries to the final file names and tells which files are left for file components */
export const resolveFiles = (blocks: Block[], names: Map<string, string>) => {
	const left = new Map(names);

	const resolved = blocks.map(block => {
		if (block.type !== "gallery") return block;

		return {
			...block,
			urls: block.urls.map(url => {
				const key = url.startsWith(ATTACHMENT) ? url.slice(ATTACHMENT.length) : null;
				if (!key) return url;

				left.delete(key);
				return ATTACHMENT + names.get(key);
			}),
		};
	});

	return { blocks: resolved, rest: [...left.values()] };
};

export const buildFile = (name: string) => new FileBuilder().setURL(ATTACHMENT + name);

export type SentFile = { id: string; name: string; url: string; size: number | null };

const DISCORD_FILE = /^https:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net)\/attachments\/\d+\/(\d+)\/([^/?#]+)/;

const parseDiscordFile = (url: string): SentFile | null => {
	const match = url.match(DISCORD_FILE);

	return match && { id: match[1], name: match[2], url, size: null };
};

/** Turns a link button row back into the editor format, null if there is anything else in it */
export const readButtons = (row: ReturnType<TopLevelComponent["toJSON"]>): LinkButton[] | null => {
	if (row.type !== ComponentType.ActionRow) return null;

	const buttons: LinkButton[] = [];
	for (const button of row.components) {
		if (button.type !== ComponentType.Button || button.style !== ButtonStyle.Link) return null;
		buttons.push({ label: button.label ?? "", url: button.url });
	}

	return buttons;
};

/** The reverse of buildContainer, null if the message has something the editor can't show */
export const readContainer = (components: TopLevelComponent[]) => {
	const json = components[0]?.toJSON();
	if (components.length !== 1 || json?.type !== ComponentType.Container) return null;

	const blocks: Block[] = [];
	const files = new Map<string, SentFile>();

	for (const component of json.components)
		if (component.type === ComponentType.TextDisplay) blocks.push({ type: "text", content: component.content });
		else if (component.type === ComponentType.Separator)
			blocks.push({
				type: "separator",
				divider: component.divider !== false,
				large: component.spacing === SeparatorSpacingSize.Large,
			});
		else if (component.type === ComponentType.MediaGallery)
			blocks.push({
				type: "gallery",
				urls: component.items.map(({ media }) => {
					const file = parseDiscordFile(media.url);
					if (!file) return media.url;

					files.set(file.id, file);
					return ATTACHMENT + file.id;
				}),
			});
		else if (component.type === ComponentType.File) {
			const file = parseDiscordFile(component.file.url);
			if (!file) return null;

			files.set(file.id, file);
		} else if (component.type === ComponentType.ActionRow) {
			const buttons = readButtons(component);
			if (!buttons) return null;

			blocks.push({ type: "buttons", buttons });
		} else return null;

	const color = json.accent_color;

	return {
		blocks,
		color: typeof color === "number" ? `#${color.toString(16).padStart(6, "0")}` : null,
		files: [...files.values()],
	};
};
