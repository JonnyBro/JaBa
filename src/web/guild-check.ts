import { BOT_PERMISSIONS } from "@/constants/index.js";
import { getGoal } from "@/helpers/economy/goal.js";
import { TEMP_VOICE_PERMISSIONS } from "@/helpers/voice/temp-voice.js";
import GameServerModel from "@/models/GameServerModel.js";
import ShopItemModel from "@/models/ShopItemModel.js";
import TicketModel from "@/models/TicketModel.js";
import useClient from "@/utils/use-client.js";
import { Guild, PermissionFlagsBits, PermissionsString } from "discord.js";

type Problem =
	/** Without a channel the permissions are missing on the whole server */
	| { type: "permissions"; permissions: PermissionsString[]; channelId: string | null }
	| { type: "channel" }
	/** The bot's role is too low to give these */
	| { type: "roles"; names: string[] }
	| { type: "deletedRoles"; count: number };

type Feature = { id: string; enabled: boolean; problems: Problem[] };

const P = PermissionFlagsBits;

const PUNISHMENT_PERMISSIONS = {
	timeout: P.ModerateMembers,
	kick: P.KickMembers,
	ban: P.BanMembers,
	softban: P.BanMembers,
};

export const checkGuild = async (guild: Guild) => {
	const { plugins } = await useClient().getGuildSettings(guild.id);
	const { birthdays, music, warns, modlog, honeypot, tickets, greetings, levels, tempVoice, starboard, suggestions } =
		plugins;
	const [gameServers, shopItems, hasTickets, goal] = await Promise.all([
		GameServerModel.find({ guildId: guild.id }, { channelId: 1 }).lean(),
		ShopItemModel.find({ guildId: guild.id, enabled: true }, { roleId: 1 }).lean(),
		TicketModel.exists({ guildId: guild.id }),
		getGoal(guild.id),
	]);

	const me = guild.members.me ?? (await guild.members.fetchMe());

	const checkServer = (permissions: bigint[]): Problem[] => {
		const missing = me.permissions.missing(permissions);
		return missing.length ? [{ type: "permissions", permissions: missing, channelId: null }] : [];
	};

	const checkChannels = (ids: (string | null)[], extra: bigint[] = []): Problem[] =>
		[...new Set(ids)]
			.filter(id => id !== null)
			.flatMap((channelId): Problem[] => {
				const channel = guild.channels.cache.get(channelId);
				if (!channel) return [{ type: "channel" }];

				const required = [P.ViewChannel, P.SendMessages, ...extra];
				// Without Connect Discord also hides the chat of a voice channel
				if (channel.isVoiceBased()) required.push(P.Connect);

				const permissions = channel.permissionsFor(me).missing(required);
				return permissions.length ? [{ type: "permissions", permissions, channelId }] : [];
			});

	const checkRoles = (ids: (string | null)[]): Problem[] => {
		const unique = [...new Set(ids)].filter(id => id !== null);
		if (!unique.length) return [];

		// Every role looks too high without this permission
		const noPermission = checkServer([P.ManageRoles]);
		if (noPermission.length) return noPermission;

		const roles = unique.map(id => guild.roles.cache.get(id));
		const names = roles.filter(role => role && !role.editable).map(role => role!.name);
		const count = roles.filter(role => !role).length;

		return [
			...(names.length ? [{ type: "roles" as const, names }] : []),
			...(count ? [{ type: "deletedRoles" as const, count }] : []),
		];
	};

	const messages = [greetings.welcome, greetings.goodbye].filter(message => message.enabled);
	const hubs = tempVoice.channels.filter(id => !guild.channels.cache.has(id));
	const rewardRoles = levels.rewards.map(reward => reward.roleId);

	const features: Feature[] = [
		{
			id: "music",
			enabled: true,
			problems: checkServer([P.Connect, P.Speak, ...(music.status ? [P.SetVoiceChannelStatus] : [])]),
		},
		{
			id: "birthdays",
			enabled: !!birthdays,
			problems: checkChannels([birthdays], [P.AddReactions, P.ReadMessageHistory]),
		},
		{
			id: "warns",
			enabled: !!(warns.rules.length || warns.automodRules.length),
			problems: checkServer([
				...warns.rules.map(rule => PUNISHMENT_PERMISSIONS[rule.action]),
				...(warns.automodRules.length ? [P.ManageGuild] : []),
			]),
		},
		{
			id: "modlog",
			enabled: !!modlog.channel,
			problems: modlog.channel ? [...checkServer([P.ViewAuditLog]), ...checkChannels([modlog.channel])] : [],
		},
		{
			id: "honeypot",
			enabled: !!honeypot.channels.length,
			problems: honeypot.channels.length
				? [
						...checkServer([PUNISHMENT_PERMISSIONS[honeypot.action]]),
						...checkChannels(
							honeypot.channels.map(channel => channel.id),
							[P.ManageMessages],
						),
					]
				: [],
		},
		{
			id: "tickets",
			enabled: !!(hasTickets || tickets.logChannel || tickets.supportRoles.length),
			problems: [
				...(hasTickets || tickets.logChannel || tickets.supportRoles.length
					? checkServer([P.CreatePrivateThreads, P.SendMessagesInThreads, P.ManageThreads])
					: []),
				...checkChannels([tickets.logChannel], [P.AttachFiles]),
			],
		},
		{ id: "shop", enabled: !!shopItems.length, problems: checkRoles(shopItems.map(item => item.roleId)) },
		{
			id: "customRoles",
			enabled: plugins.economy.role.enabled,
			problems: plugins.economy.role.enabled ? checkServer([P.ManageRoles]) : [],
		},
		{
			id: "goal",
			enabled: !!goal,
			problems: goal ? [...checkChannels([goal.channelId]), ...checkRoles([goal.reward.roleId])] : [],
		},
		{
			id: "greetings",
			enabled: !!messages.length || greetings.dm.enabled,
			problems: checkChannels(messages.map(message => message.channel)),
		},
		{
			id: "autoroles",
			enabled: !!greetings.autoroles.length,
			problems: checkRoles(greetings.autoroles),
		},
		{
			id: "levels",
			enabled: levels.xp.enabled || levels.xp.voice.enabled,
			problems: [
				...(levels.mode === "channel" ? checkChannels([levels.channel]) : []),
				...checkRoles(rewardRoles),
			],
		},
		{
			id: "tempVoice",
			enabled: !!tempVoice.channels.length,
			problems: tempVoice.channels.length
				? [...checkServer(TEMP_VOICE_PERMISSIONS), ...hubs.map(() => ({ type: "channel" as const }))]
				: [],
		},
		{ id: "starboard", enabled: !!starboard.channel, problems: checkChannels([starboard.channel]) },
		{
			id: "suggestions",
			enabled: !!suggestions.channel,
			problems: checkChannels([suggestions.channel], suggestions.threads ? [P.CreatePublicThreads] : []),
		},
		{
			id: "gameServers",
			enabled: !!gameServers.length,
			problems: checkChannels(gameServers.map(server => server.channelId)),
		},
	];

	return { features, missing: me.permissions.missing(BOT_PERMISSIONS) };
};
