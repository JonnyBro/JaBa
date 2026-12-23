import { shortenString } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import PlayerStateModel from "@/models/PlayerStateModel.js";
import useClient from "@/utils/use-client.js";
import { ChannelType, PermissionFlagsBits, Routes } from "discord.js";
import { Player, Track } from "lavalink-client";

/** The channel whose status the bot has set, so it never clears a status it didn't write */
const STATUS_KEY = "voiceStatusChannel";
/** Set by the button, wins over the server setting until the player is destroyed */
const OVERRIDE_KEY = "voiceStatusEnabled";
const MAX_TITLE = 100;
const MAX_AUTHOR = 50;

export const getVoiceStatusOverride = (player: Player) => player.getData<boolean | undefined>(OVERRIDE_KEY) ?? null;

export const setVoiceStatusOverride = (player: Player, enabled: boolean) => player.setData(OVERRIDE_KEY, enabled);

const isEnabled = async (player: Player) =>
	getVoiceStatusOverride(player) ?? (await useClient().getGuildData(player.guildId)).plugins.music.status;

/** null when the bot can't change the status of this channel at all */
export const getVoiceStatusState = async (player: Player) => {
	const client = useClient();
	const me = client.guilds.cache.get(player.guildId)?.members.me;
	const channel = player.voiceChannelId ? client.channels.cache.get(player.voiceChannelId) : null;
	if (!me || channel?.type !== ChannelType.GuildVoice) return null;
	if (!channel.permissionsFor(me).has(PermissionFlagsBits.SetVoiceChannelStatus)) return null;

	return isEnabled(player);
};

const putStatus = async (guildId: string, channelId: string, status: string | null) => {
	const client = useClient();
	const me = client.guilds.cache.get(guildId)?.members.me;
	const channel = client.channels.cache.get(channelId);
	if (!me || channel?.type !== ChannelType.GuildVoice) return false;

	// Outside of the channel Discord also wants Manage Channels
	const required = [PermissionFlagsBits.SetVoiceChannelStatus];
	if (me.voice.channelId !== channelId) required.push(PermissionFlagsBits.ManageChannels);
	if (!channel.permissionsFor(me).has(required)) return false;

	try {
		await client.rest.put(Routes.channelVoiceStatus(channelId), { body: { status } });
		return true;
	} catch (error) {
		logger.debug(`[Lavalink] Can't change the voice status in ${guildId}:`, error);
		return false;
	}
};

export const clearVoiceStatus = async (player: Player) => {
	const channelId = player.getData<string | undefined>(STATUS_KEY);
	if (!channelId) return;

	player.deleteData(STATUS_KEY);
	await putStatus(player.guildId, channelId, null);
};

export const showTrackInStatus = async (player: Player, track: Track, channelId = player.voiceChannelId) => {
	if (!channelId || !(await isEnabled(player))) return clearVoiceStatus(player);

	const isShown = player.getData<string | undefined>(STATUS_KEY) === channelId;
	if (!isShown) await clearVoiceStatus(player);

	const title = shortenString(track.info.title || "Unknown", MAX_TITLE);
	const author = track.info.author && shortenString(track.info.author.replace(/ - Topic$/, ""), MAX_AUTHOR);
	const text = `🎵 ${[title, author].filter(Boolean).join(" - ")}`;

	// Remember the channel before the request, so turning the status off meanwhile still clears it
	player.setData(STATUS_KEY, channelId);
	if (!(await putStatus(player.guildId, channelId, text)) && !isShown) player.deleteData(STATUS_KEY);
};

export const toggleVoiceStatus = async (player: Player) => {
	const enabled = !(await isEnabled(player));
	setVoiceStatusOverride(player, enabled);

	await PlayerStateModel.updateOne({ guildId: player.guildId }, { voiceStatus: enabled }).catch(error =>
		logger.warn(`[Lavalink] Failed to save the voice status setting in ${player.guildId}:`, error),
	);

	// Not awaited: Discord can rate limit the status, and the buttons shouldn't wait for it
	if (player.queue.current)
		void showTrackInStatus(player, player.queue.current as Track).catch(error =>
			logger.warn(`[Lavalink] Failed to update the voice status in ${player.guildId}:`, error),
		);
};
