import { SentFile } from "@/helpers/messages/message-blocks.js";
import { transliterate } from "@/helpers/transliterate.js";
import { FastifyRequest } from "fastify";

export const MAX_FILES = 10;
export const MAX_FILES_SIZE = 10 * 1024 * 1024;
export const SIZE_ERROR = `Files can take up to ${MAX_FILES_SIZE / 1024 / 1024} MB in total`;

const MAX_PAYLOAD_SIZE = 256 * 1024;
const DOWNLOAD_TIMEOUT = 30_000;

export type MessageFile = { key: string; name: string; data: Buffer };

/** Reads a form with a JSON "payload" field, the field name of every file is the key the payload refers to it by */
export const readMessageForm = async (req: FastifyRequest) => {
	const files: MessageFile[] = [];
	let payload: Record<string, unknown> | null = null;
	let size = 0;

	const parts = req.parts({
		limits: { fields: 1, fieldSize: MAX_PAYLOAD_SIZE, files: MAX_FILES, fileSize: MAX_FILES_SIZE },
	});

	for await (const part of parts)
		if (part.type === "file") {
			// The rest of the form still has to be read, otherwise the browser never gets the error
			if (size > MAX_FILES_SIZE) {
				part.file.resume();
				continue;
			}

			const data = await part.toBuffer();
			size += data.length;
			files.push({ key: part.fieldname, name: part.filename, data });
		} else if (part.fieldname === "payload")
			try {
				payload = JSON.parse(String(part.value)) as Record<string, unknown> | null;
			} catch {
				return "Invalid message";
			}

	if (size > MAX_FILES_SIZE) return SIZE_ERROR;
	if (!payload || typeof payload !== "object") return "Invalid message";

	return { payload, files };
};

/** Discord changes unusual file names on its side, and attachment:// links to them stop working */
export const uniqueNames = (files: { key: string; name: string }[]) => {
	const names = new Map<string, string>();
	const used = new Set<string>();

	for (const { key, name } of files) {
		const dot = name.lastIndexOf(".");
		const clean = (text: string) =>
			transliterate(text)
				.replace(/[^\w-]+/g, "_")
				.replace(/^_+|_+$/g, "");
		const base = clean(dot > 0 ? name.slice(0, dot) : name).slice(0, 80) || "file";
		const extension = dot > 0 ? clean(name.slice(dot + 1)).slice(0, 10) : "";

		let unique = "";
		for (let i = 1; !unique || used.has(unique.toLowerCase()); i++)
			unique = `${base}${i > 1 ? `-${i}` : ""}${extension && `.${extension}`}`;

		used.add(unique.toLowerCase());
		names.set(key, unique);
	}

	return names;
};

export const downloadFiles = async (files: SentFile[]): Promise<MessageFile[] | string> => {
	const downloaded: MessageFile[] = [];
	let size = 0;

	for (const file of files) {
		const res = await fetch(file.url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT) }).catch(() => null);
		if (!res?.ok) return `Couldn't get ${file.name} from Discord, remove it and upload it again`;

		size += Number(res.headers.get("content-length"));
		if (size > MAX_FILES_SIZE) {
			await res.body?.cancel();
			return SIZE_ERROR;
		}

		downloaded.push({ key: file.id, name: file.name, data: Buffer.from(await res.arrayBuffer()) });
	}

	return downloaded;
};
