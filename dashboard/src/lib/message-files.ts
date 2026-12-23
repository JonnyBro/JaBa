import type { SentMessage } from "@/api/types";

export const MAX_FILES = 10;
export const MAX_FILES_SIZE = 10 * 1024 * 1024;

const ATTACHMENT = "attachment://";
const IMAGE = /\.(png|jpe?g|gif|webp|avif)$/i;
const VIDEO = /\.(mp4|webm|mov)$/i;

export type MessageFile = {
	key: string;
	name: string;
	/** Unknown for files of messages with blocks, Discord doesn't tell it */
	size: number | null;
	/** Link for the preview, null if the browser can't show the file as an image */
	image: string | null;
	/** Missing for files that are already in the message */
	file?: File;
};

export const attachmentUrl = (key: string) => ATTACHMENT + key;

export const attachmentKey = (url: string) => (url.startsWith(ATTACHMENT) ? url.slice(ATTACHMENT.length) : null);

export const isMedia = ({ name }: MessageFile) => IMAGE.test(name) || VIDEO.test(name);

// crypto.randomUUID() only exists on HTTPS pages and localhost. The time keeps keys apart from the ones
// scheduled messages have saved before
const keyPrefix = `new-${Date.now().toString(36)}`;
let nextKey = 0;

export const fromUpload = (file: File): MessageFile => ({
	key: `${keyPrefix}-${nextKey++}`,
	name: file.name,
	size: file.size,
	image: IMAGE.test(file.name) ? URL.createObjectURL(file) : null,
	file,
});

export const fromSent = ({ id, name, url, size }: SentMessage["files"][number]): MessageFile => ({
	key: id,
	name,
	size,
	image: IMAGE.test(name) ? url : null,
});

export const releaseFile = ({ image, file }: MessageFile) => {
	if (file && image) URL.revokeObjectURL(image);
};
