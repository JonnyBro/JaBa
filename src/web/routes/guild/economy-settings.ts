import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { ECONOMY_DEFAULTS, ECONOMY_LIMITS, EconomySettings } from "@/models/GuildModel.js";
import useClient from "@/utils/use-client.js";
import { FastifyInstance } from "fastify";
import { logAction } from "../../audit.js";
import { fail, send } from "../../utils.js";

type Section = Record<string, number | boolean>;
type Sections = Record<keyof EconomySettings, Section>;

const SECTIONS = Object.keys(ECONOMY_DEFAULTS) as (keyof EconomySettings)[];

const mapSections = (map: (name: keyof EconomySettings) => Section) =>
	Object.fromEntries(SECTIONS.map(name => [name, map(name)])) as Sections;

const serialize = (settings: EconomySettings) =>
	mapSections(name =>
		Object.fromEntries(
			Object.keys(ECONOMY_DEFAULTS[name]).map(key => [key, (settings[name] as unknown as Section)[key]]),
		),
	);

const parse = (body: Record<string, unknown>): Sections | string => {
	const parsed = mapSections(() => ({}));

	for (const name of SECTIONS) {
		const input = (body[name] ?? {}) as Record<string, unknown>;
		parsed[name].enabled = input.enabled === true;

		for (const [key, [min, max]] of Object.entries(ECONOMY_LIMITS[name])) {
			const value = input[key];
			if (!Number.isInteger(value) || (value as number) < min || (value as number) > max)
				return `${name}: ${key} must be a whole number from ${min} to ${max}`;

			parsed[name][key] = value as number;
		}
	}

	for (const game of ["slots", "coinflip"] as const)
		if (parsed[game].minBet > parsed[game].maxBet) return `${game}: the lowest bet is above the highest one`;

	return parsed;
};

export default async function economySettingsRoutes(fastify: FastifyInstance) {
	fastify.get("/economy/settings", async (req, reply) =>
		send(reply, {
			settings: serialize(await getEconomySettings(req.guild.id)),
			defaults: ECONOMY_DEFAULTS,
			limits: ECONOMY_LIMITS,
		}),
	);

	fastify.put("/economy/settings", async (req, reply) => {
		const settings = parse((req.body ?? {}) as Record<string, unknown>);
		if (typeof settings === "string") return fail(reply, 400, settings);

		const guildData = await useClient().getGuildData(req.guild.id);
		const before = serialize(guildData.plugins.economy);

		guildData.set("plugins.economy", settings);
		await guildData.save();

		const after = serialize(guildData.plugins.economy);
		await logAction(req, req.guild.id, { action: "economy.settings", details: { before, after } });

		return send(reply, after);
	});
}
