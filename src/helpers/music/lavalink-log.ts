import { PROJECT_ROOT } from "@/constants/index.js";
import { LogLine } from "@/helpers/logger.js";
import useClient from "@/utils/use-client.js";
import { open } from "node:fs/promises";
import { join } from "node:path";

const HISTORY_BYTES = 256 * 1024;
const HISTORY_LINES = 500;
const POLL_INTERVAL = 1000;

type LogHandlers = {
	onHistory: (lines: LogLine[]) => void;
	onLines: (lines: LogLine[]) => void;
	onMissing: () => void;
};

const getLogPath = () =>
	join(
		useClient().configService.get<string>("LAVALINK_LOGS_DIR") || join(PROJECT_ROOT, "..", "lavalink", "logs"),
		"spring.log",
	);

// 2026-12-13T10:00:00.000Z  INFO 1 --- [Lavalink] [  thread] l.server.io.SocketServer   : message
const parseHeader = (line: string): LogLine | null => {
	const match = line.match(/^(\d{4}-\d\d-\d\dT\S+)\s+([A-Z]+)\s.*?--- (.*)$/);
	if (!match) return null;

	return {
		time: Date.parse(match[1]),
		level: match[2],
		text: match[3].replace(/^(?:\[[^\]]*\]\s*)+/, "").replace(/\s+: /, ": "),
	};
};

/** Reads whole lines only, an unfinished one is left for the next time */
const readFrom = async (path: string, getStart: (size: number) => number) => {
	const file = await open(path, "r");
	try {
		const { size } = await file.stat();
		const start = getStart(size);
		const { buffer, bytesRead } = await file.read(Buffer.alloc(size - start), 0, size - start, start);
		const length = buffer.subarray(0, bytesRead).lastIndexOf("\n") + 1;

		return { start, end: start + length, text: buffer.toString("utf8", 0, length) };
	} finally {
		await file.close();
	}
};

/** Follows the Lavalink log file, returns a function that stops it */
export const followLavalinkLog = ({ onHistory, onLines, onMissing }: LogHandlers) => {
	const path = getLogPath();
	let offset: number | null = null;
	let last: LogLine | null = null;
	let missing = false;
	let stopped = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const parse = (text: string) => {
		const lines: LogLine[] = [];

		for (const raw of text.split(/\r?\n/).slice(0, -1)) {
			const header = parseHeader(raw);
			if (header) {
				last = header;
				lines.push(header);
			} else if (lines.length) lines[lines.length - 1].text += `\n${raw}`;
			else if (last)
				// A stack trace can be cut between two reads
				lines.push({ time: last.time, level: last.level, text: raw });
		}

		return lines;
	};

	const poll = async () => {
		try {
			const first = offset === null;
			const chunk = await readFrom(path, size => {
				if (offset === null) return Math.max(0, size - HISTORY_BYTES);
				// The file gets smaller when Lavalink starts a new one
				return size < offset ? 0 : offset;
			});
			if (stopped) return;

			offset = chunk.end;
			missing = false;

			const lines = parse(chunk.text);
			if (first) onHistory(lines.slice(-HISTORY_LINES));
			else if (lines.length) onLines(lines);
		} catch {
			if (stopped) return;

			offset = null;
			if (!missing) onMissing();
			missing = true;
		}

		timer = setTimeout(poll, POLL_INTERVAL);
	};

	void poll();

	return () => {
		stopped = true;
		clearTimeout(timer);
	};
};
