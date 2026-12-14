import languageMeta from "@/services/languages/language-meta.js";
import useClient from "@/utils/use-client.js";
import { ChannelType } from "discord.js";
import { FastifyInstance } from "fastify";
import { send } from "../../utils.js";
import { getSettings } from "./settings.js";

export default async function infoRoutes(fastify: FastifyInstance) {
	fastify.get("/", async (req, reply) => {
		const guild = req.guild;
		const info = {
			id: guild.id,
			name: guild.name,
			icon: guild.iconURL({ size: 128 }),
			memberCount: guild.memberCount,
			embedColor: useClient().configService.get<string>("EMBED_COLOR") || null,
			canManage: req.canManage,
		};

		if (!req.canManage) return send(reply, info);

		const listChannels = (...types: ChannelType[]) =>
			[...guild.channels.cache.values()]
				.filter(c => !c.isThread())
				.filter(c => types.includes(c.type))
				.sort((a, b) => a.rawPosition - b.rawPosition)
				.map(c => ({ id: c.id, name: c.name, category: c.parent?.name ?? null }));

		return send(reply, {
			...info,
			settings: await getSettings(guild.id),
			channels: listChannels(ChannelType.GuildText, ChannelType.GuildAnnouncement),
			voiceChannels: listChannels(ChannelType.GuildVoice, ChannelType.GuildStageVoice),
			roles: guild.roles.cache
				.filter(role => role.id !== guild.id && !role.managed)
				.sort((a, b) => b.position - a.position)
				.map(role => ({ id: role.id, name: role.name, color: role.hexColor })),
			languages: useClient().i18n.SupportedLanguages.map(locale => {
				const meta = languageMeta.find(l => l.locale === locale);

				return { locale, name: meta?.name ?? locale, nativeName: meta?.nativeName ?? locale };
			}),
		});
	});
}
