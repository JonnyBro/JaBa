import useClient from "@/utils/use-client.js";
import { LavalinkNode } from "lavalink-client";

const REQUEST_TIMEOUT = 5000;
const TOP_GUILDS = 10;

type Sample = { name: string; labels: Record<string, string>; value: number };

const parseSamples = (text: string): Sample[] =>
	text
		.split("\n")
		.map(line => line.match(/^(\w+)(?:\{(.*)\})? (\S+)/))
		.filter((match): match is RegExpMatchArray => !!match)
		.map(([, name, labels, value]) => ({
			name,
			labels: Object.fromEntries(
				[...(labels ?? "").matchAll(/(\w+)="((?:\\.|[^"\\])*)"/g)].map(([, key, label]) => [key, label]),
			),
			value: Number(value),
		}));

const sumBy = (samples: Sample[], label: string) => {
	const totals = new Map<string, number>();
	for (const { labels, value } of samples) {
		const key = labels[label] ?? "";
		totals.set(key, (totals.get(key) ?? 0) + value);
	}

	return [...totals].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
};

/** Returns null when Prometheus metrics are turned off in the Lavalink config */
export const getLavalinkMetrics = async (node: LavalinkNode) => {
	const { host, port, secure, authorization } = node.options;

	// Metrics live outside of /v4, so node.request() can't reach them.
	// Lavalink skips the password check only when the endpoint is set in its config
	const response = await fetch(`${secure ? "https" : "http"}://${host}:${port}/metrics`, {
		headers: { ["Authorization"]: authorization },
		signal: AbortSignal.timeout(REQUEST_TIMEOUT),
	});
	if (response.status === 404) return null;
	if (!response.ok) throw new Error(`Lavalink metrics answered ${response.status}`);

	const samples = parseSamples(await response.text());
	const named = (name: string) => samples.filter(sample => sample.name === name);
	const total = (name: string, labels: Record<string, string> = {}) =>
		named(name)
			.filter(sample => Object.entries(labels).every(([key, value]) => sample.labels[key] === value))
			.reduce((sum, sample) => sum + sample.value, 0);

	const played = named("lavalink_tracks_played_total");
	const guilds = useClient().guilds.cache;

	return {
		played: total("lavalink_tracks_played_total"),
		sources: sumBy(played, "source"),
		guilds: sumBy(played, "guild_id")
			.slice(0, TOP_GUILDS)
			.map(({ key, count }) => ({ key: guilds.get(key)?.name ?? key, count })),
		loads: sumBy(named("lavalink_item_load_results_total"), "result"),
		gc: {
			count: total("lavalink_gc_pauses_seconds_count"),
			seconds: total("lavalink_gc_pauses_seconds_sum"),
		},
		logs: {
			errors: total("logback_appender_total", { level: "error" }),
			warnings: total("logback_appender_total", { level: "warn" }),
		},
	};
};
