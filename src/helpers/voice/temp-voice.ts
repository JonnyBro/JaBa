import { translateContext } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import { destroyPlayer } from "@/helpers/music/music.js";
import TempVoiceModel, { ITempVoiceSchema } from "@/models/TempVoiceModel.js";
import useClient from "@/utils/use-client.js";
import {
	ChannelType,
	DiscordAPIError,
	Guild,
	GuildMember,
	OverwriteType,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
	VoiceChannel,
} from "discord.js";

export const MAX_CHANNEL_NAME = 100;
export const MAX_USER_LIMIT = 99;

export const TEMP_VOICE_PERMISSIONS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.Connect,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.ManageChannels,
	PermissionFlagsBits.ManageRoles,
	PermissionFlagsBits.MoveMembers,
];

const ENTER = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.Connect;
const BOT_ACCESS =
	ENTER | PermissionFlagsBits.SendMessages | PermissionFlagsBits.ManageChannels | PermissionFlagsBits.MoveMembers;

export const getTempVoiceSettings = async (guildId: string) =>
	(await useClient().getGuildSettings(guildId)).plugins.tempVoice;

/** Bots don't keep a channel alive */
const hasPeople = (channel: VoiceChannel) =>
	channel.guild.voiceStates.cache.some(state => state.channelId === channel.id && !state.member?.user.bot);

const buildOverwrites = (
	guild: Guild,
	record: Pick<ITempVoiceSchema, "ownerId" | "locked" | "hidden" | "allowed" | "blocked" | "base">,
) => {
	const me = guild.members.me!;
	const entries = new Map(
		record.base.map(({ id, type, allow, deny }) => [id, { id, type, allow: BigInt(allow), deny: BigInt(deny) }]),
	);

	const change = (id: string, type: OverwriteType, { allow = 0n, deny = 0n }) => {
		const entry = entries.get(id) ?? { id, type, allow: 0n, deny: 0n };

		entry.allow = (entry.allow & ~deny) | allow;
		entry.deny = (entry.deny & ~allow) | deny;
		entries.set(id, entry);
	};

	const closed =
		(record.locked ? PermissionFlagsBits.Connect : 0n) | (record.hidden ? PermissionFlagsBits.ViewChannel : 0n);
	if (closed) {
		// A role that is allowed in would win over the denied @everyone
		for (const entry of entries.values())
			if (entry.type === OverwriteType.Role && !(entry.allow & PermissionFlagsBits.ManageChannels))
				entry.allow &= ~closed;

		change(guild.id, OverwriteType.Role, { deny: closed });
	}

	for (const id of record.allowed) change(id, OverwriteType.Member, { allow: ENTER });
	for (const id of record.blocked) change(id, OverwriteType.Member, { deny: PermissionFlagsBits.Connect });

	change(record.ownerId, OverwriteType.Member, { allow: ENTER | PermissionFlagsBits.SetVoiceChannelStatus });
	change(me.id, OverwriteType.Member, { allow: BOT_ACCESS });

	// Discord rejects permissions the bot doesn't have itself, and Manage Roles from anyone but admins
	const isAdmin = me.permissions.has(PermissionFlagsBits.Administrator);
	const usable = isAdmin ? ~0n : me.permissions.bitfield & ~PermissionFlagsBits.ManageRoles;

	return [...entries.values()].map(entry => ({ ...entry, allow: entry.allow & usable, deny: entry.deny & usable }));
};

const getOwnedChannel = async (member: GuildMember) => {
	const record = await TempVoiceModel.findOne({ guildId: member.guild.id, ownerId: member.id }).lean();
	const channel = record && member.guild.channels.cache.get(record.channelId);

	return channel?.type === ChannelType.GuildVoice ? channel : null;
};

const deleteTempChannel = async (channel: VoiceChannel) => {
	const player = useClient().lavalink.getPlayer(channel.guild.id);
	if (player?.voiceChannelId === channel.id) await destroyPlayer(player, "temporary channel is empty");

	try {
		await channel.delete("Everyone left the temporary channel");
	} catch (error) {
		if (!(error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownChannel)) {
			logger.warn(`[TempVoice] Can't delete ${channel.id} in ${channel.guild.id}:`, error);
			return;
		}
	}

	await TempVoiceModel.deleteOne({ channelId: channel.id });
};

export const deleteIfEmpty = async (channel: VoiceChannel) => {
	if (hasPeople(channel) || !(await TempVoiceModel.exists({ channelId: channel.id }))) return;

	await deleteTempChannel(channel);
};

const getChannelName = async (member: GuildMember, template: string | null) => {
	const user = member.displayName;
	const name = template
		? template.replaceAll("{user}", user)
		: await translateContext(member.guild, "tempvoice:DEFAULT_NAME", { user });

	return name.slice(0, MAX_CHANNEL_NAME);
};

/** Moves the member to a new channel, or to the one they already have. Returns only a new one */
export const createTempChannel = async (member: GuildMember, hub: VoiceChannel) => {
	const { guild } = member;

	const owned = await getOwnedChannel(member);
	if (owned) {
		await member.voice.setChannel(owned);
		return null;
	}

	const settings = await getTempVoiceSettings(guild.id);
	const access = {
		ownerId: member.id,
		locked: false,
		hidden: false,
		allowed: [],
		blocked: [],
		base: hub.permissionOverwrites.cache.map(({ id, type, allow, deny }) => ({
			id,
			type,
			allow: String(allow.bitfield),
			deny: String(deny.bitfield),
		})),
	};

	const channel = await guild.channels.create({
		name: await getChannelName(member, settings.name),
		type: ChannelType.GuildVoice,
		parent: hub.parentId,
		bitrate: hub.bitrate,
		rtcRegion: hub.rtcRegion ?? undefined,
		userLimit: settings.limit,
		permissionOverwrites: buildOverwrites(guild, access),
		reason: `Temporary channel for ${member.user.username}`,
	});

	try {
		const record = await TempVoiceModel.create({
			...access,
			guildId: guild.id,
			channelId: channel.id,
			hubId: hub.id,
		});

		// Whoever left while the channel was being made shouldn't be pulled back in
		if (member.voice.channelId !== hub.id) throw new Error("The member left the creator channel");
		await member.voice.setChannel(channel);

		return { channel, record: record.toObject() };
	} catch (error) {
		await deleteTempChannel(channel);
		logger.debug(`[TempVoice] Can't move ${member.id} in ${guild.id}:`, error);

		return null;
	}
};

export type AccessChange = Partial<Pick<ITempVoiceSchema, "ownerId" | "locked" | "hidden" | "allowed" | "blocked">>;

/** Saves the change first, so two changes at once both end up in the permissions */
export const changeAccess = async (channel: VoiceChannel, record: ITempVoiceSchema, change: AccessChange) => {
	const updated = await TempVoiceModel.findOneAndUpdate({ channelId: channel.id }, change, {
		returnDocument: "after",
	}).lean();
	if (!updated) return record;

	try {
		await channel.permissionOverwrites.set(buildOverwrites(channel.guild, updated));
		return updated;
	} catch (error) {
		const previous = Object.fromEntries(Object.keys(change).map(key => [key, record[key as keyof AccessChange]]));
		await TempVoiceModel.updateOne({ channelId: channel.id }, previous);

		throw error;
	}
};

/** An invite can't let in someone the server itself keeps out of the creator channel */
export const canBeInvited = (member: GuildMember, hubId: string) => {
	const hub = member.guild.channels.cache.get(hubId);

	return !hub || hub.permissionsFor(member).has(ENTER);
};
