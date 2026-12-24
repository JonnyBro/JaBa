import { translateContext } from "@/helpers/functions.js";
import { MAX_CHANNEL_NAME, MAX_USER_LIMIT, TEMP_VOICE_PERMISSIONS } from "@/helpers/voice/temp-voice.js";
import { TempVoiceSettings } from "@/models/GuildModel.js";
import TempVoiceModel from "@/models/TempVoiceModel.js";
import useClient from "@/utils/use-client.js";
import { ChannelType } from "discord.js";
import { FastifyInstance } from "fastify";
import { logAction } from "../../audit.js";
import { fail, send } from "../../utils.js";

const MAX_CREATORS = 5;

const serialize = (settings: TempVoiceSettings) => ({
	channels: [...settings.channels],
	name: settings.name,
	limit: settings.limit,
});

export default async function tempVoiceRoutes(fastify: FastifyInstance) {
	fastify.get("/temp-voice", async (req, reply) => {
		const guild = req.guild;
		const guildData = await useClient().getGuildSettings(guild.id);
		const temporary = new Set(await TempVoiceModel.distinct("channelId", { guildId: guild.id }));

		return send(reply, {
			settings: serialize(guildData.plugins.tempVoice),
			channels: guild.channels.cache
				.filter(channel => channel.type === ChannelType.GuildVoice && !temporary.has(channel.id))
				.map(channel => ({ id: channel.id, name: channel.name, category: channel.parent?.name ?? null })),
			defaultName: await translateContext(guild, "tempvoice:DEFAULT_NAME", { user: "{user}" }),
			hasPermissions: !!guild.members.me?.permissions.has(TEMP_VOICE_PERMISSIONS),
		});
	});

	fastify.put("/temp-voice", async (req, reply) => {
		const guild = req.guild;
		const body = (req.body ?? {}) as Record<string, unknown>;

		// Channels deleted in Discord just drop out
		const channels = [...new Set(Array.isArray(body.channels) ? body.channels : [])].filter(
			(id): id is string =>
				typeof id === "string" && guild.channels.cache.get(id)?.type === ChannelType.GuildVoice,
		);
		if (channels.length > MAX_CREATORS)
			return fail(reply, 400, `There can be up to ${MAX_CREATORS} creator channels`);
		if (await TempVoiceModel.exists({ channelId: { $in: channels } }))
			return fail(reply, 400, "A temporary channel can't be a creator channel");

		const name = typeof body.name === "string" ? body.name.trim() : "";
		if (name.length > MAX_CHANNEL_NAME)
			return fail(reply, 400, `The name can be up to ${MAX_CHANNEL_NAME} characters`);

		const limit = body.limit;
		if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 0 || limit > MAX_USER_LIMIT)
			return fail(reply, 400, `The member limit must be from 0 to ${MAX_USER_LIMIT}`);

		const guildData = await useClient().getGuildData(guild.id);
		const before = serialize(guildData.plugins.tempVoice);

		guildData.set("plugins.tempVoice", { channels, name: name || null, limit });
		await guildData.save();

		const after = serialize(guildData.plugins.tempVoice);
		await logAction(req, guild.id, { action: "tempvoice.settings", details: { before, after } });

		return send(reply, after);
	});
}
