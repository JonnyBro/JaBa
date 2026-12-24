import logger from "@/helpers/logger.js";
import { clearEmptyChannelTimer, deleteNowPlaying } from "@/helpers/music/music.js";
import { deletePlayerState } from "@/helpers/music/music-resume.js";
import { clearVoiceStatus } from "@/helpers/music/voice-status.js";
import { Player } from "lavalink-client";

export const data = {
	name: "playerDestroy",
	player: true,
	once: false,
};

export async function run(player: Player, reason?: string) {
	clearEmptyChannelTimer(player.guildId);
	await deleteNowPlaying(player);
	await deletePlayerState(player.guildId);
	await clearVoiceStatus(player);

	logger.debug(`[Lavalink] Player destroyed in ${player.guildId}:`, reason || "No reason given");
}
