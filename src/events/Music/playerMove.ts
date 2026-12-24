import { showTrackInStatus } from "@/helpers/music/voice-status.js";
import { Player, Track } from "lavalink-client";

export const data = {
	name: "playerMove",
	player: true,
	once: false,
};

export async function run(player: Player, _oldChannelId: string, newChannelId: string) {
	if (player.queue.current) await showTrackInStatus(player, player.queue.current as Track, newChannelId);
}
