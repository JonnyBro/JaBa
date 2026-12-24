import { shortenString, translateContext } from "@/helpers/functions.js";
import { createText } from "@/utils/create-container.js";
import { ContainerBuilder, MediaGalleryItemBuilder, Message } from "discord.js";

// Together with the links and the header it has to fit into 4000 characters
const MAX_TEXT = 2600;
const MAX_LINKS = 3;
const MAX_FILE_NAME = 60;
const MAX_MEDIA = 10;

const isMedia = (contentType: string | null) => /^(image|video)\//.test(contentType ?? "");

/** Adds the text, pictures and files of the message to the container, `context` sets the language */
export const addMessageContent = async (container: ContainerBuilder, message: Message, context = message) => {
	// A forwarded message keeps everything in its snapshot
	const source = message.messageSnapshots.first() ?? message;
	const attachments = [...(source.attachments?.values() ?? [])];
	const embeds = source.embeds ?? [];

	const text =
		source.content ||
		embeds
			.filter(embed => embed.data.type === "rich")
			.flatMap(embed => [embed.title && `**${embed.title}**`, embed.description])
			.filter(Boolean)
			.join("\n");
	if (text) container.addTextDisplayComponents(createText(shortenString(text, MAX_TEXT)));

	const media = [
		...attachments.filter(a => isMedia(a.contentType)).map(a => ({ url: a.url, spoiler: a.spoiler })),
		...embeds.flatMap(embed => {
			const isGif = (embed.data.type as string | undefined) === "gifv";
			const url = (isGif && embed.video?.url) || embed.image?.url || embed.thumbnail?.url;

			return url ? [{ url, spoiler: false }] : [];
		}),
	].slice(0, MAX_MEDIA);
	if (media.length)
		container.addMediaGalleryComponents(gallery =>
			gallery.addItems(
				media.map(({ url, spoiler }) => new MediaGalleryItemBuilder().setURL(url).setSpoiler(spoiler)),
			),
		);

	const files = attachments.filter(a => !isMedia(a.contentType));
	if (files.length) {
		const attached = await translateContext(context, "misc:QUOTE_ATTACHED");
		const links = files.slice(0, MAX_LINKS).map(a => `[${shortenString(a.name, MAX_FILE_NAME)}](${a.url})`);
		if (files.length > MAX_LINKS) links.push(`+${files.length - MAX_LINKS}`);

		container.addTextDisplayComponents(createText(`-# ${attached}: ${links.join(", ")}`));
	}
};
