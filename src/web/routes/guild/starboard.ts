import { STARBOARD_DEFAULT_EMOJI, StarboardSettings } from "@/models/GuildModel.js";
import useClient from "@/utils/use-client.js";
import { FastifyInstance } from "fastify";
import { logAction } from "../../audit.js";
import { getSendableChannel } from "../../channels.js";
import { fail, send } from "../../utils.js";

const MAX_COUNT = 100;
const MAX_IGNORED = 25;
const CUSTOM_EMOJI = /^<a?:\w+:(\d+)>$/;
// The "v" flag needs a newer TypeScript target in a regular literal
const UNICODE_EMOJI = new RegExp("^\\p{RGI_Emoji}$", "v");

const serialize = (settings: StarboardSettings) => ({
	channel: settings.channel,
	emoji: settings.emoji,
	count: settings.count,
	selfStar: settings.selfStar,
	ignoredChannels: [...settings.ignoredChannels],
});

export default async function starboardRoutes(fastify: FastifyInstance) {
	fastify.get("/starboard", async (req, reply) => {
		const [guildData, emojis] = await Promise.all([
			useClient().getGuildSettings(req.guild.id),
			req.guild.emojis.fetch(),
		]);

		return send(reply, {
			settings: serialize(guildData.plugins.starboard),
			emojis: emojis.map(emoji => ({
				value: emoji.toString(),
				name: emoji.name,
				url: emoji.imageURL({ size: 64 }),
			})),
		});
	});

	fastify.put("/starboard", async (req, reply) => {
		const guild = req.guild;
		const body = (req.body ?? {}) as Record<string, unknown>;

		let channel: string | null = null;
		if (body.channel) {
			const sendable = getSendableChannel(guild, body.channel);
			if (!sendable) return fail(reply, 400, "The bot can't send messages in the starboard channel");

			channel = sendable.id;
		}

		let emoji = typeof body.emoji === "string" ? body.emoji.trim() : "";
		const customId = emoji.match(CUSTOM_EMOJI)?.[1];
		if (customId) {
			// Settings imported from another server can have an emoji that isn't here
			const custom = (await guild.emojis.fetch()).get(customId);
			emoji = custom?.toString() ?? STARBOARD_DEFAULT_EMOJI;
		} else if (!UNICODE_EMOJI.test(emoji) && !UNICODE_EMOJI.test(`${emoji}\uFE0F`))
			return fail(reply, 400, "Enter one emoji");

		const count = body.count;
		if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > MAX_COUNT)
			return fail(reply, 400, `The number of reactions must be from 1 to ${MAX_COUNT}`);

		const ignored = Array.isArray(body.ignoredChannels) ? body.ignoredChannels : [];
		const ignoredChannels = [
			...new Set(ignored.filter((id): id is string => typeof id === "string" && guild.channels.cache.has(id))),
		];
		if (ignoredChannels.length > MAX_IGNORED)
			return fail(reply, 400, `There can be up to ${MAX_IGNORED} ignored channels`);

		const guildData = await useClient().getGuildData(guild.id);
		const before = serialize(guildData.plugins.starboard);

		guildData.set("plugins.starboard", {
			channel,
			emoji,
			count,
			selfStar: body.selfStar === true,
			ignoredChannels,
		});
		await guildData.save();

		const after = serialize(guildData.plugins.starboard);
		await logAction(req, guild.id, { action: "starboard.settings", details: { before, after } });

		return send(reply, after);
	});
}
