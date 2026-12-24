import { checkEmptyChannel } from "@/helpers/music/music.js";
import { Player } from "lavalink-client";

export const data = {
	name: "playerVoiceLeave",
	player: true,
	once: false,
};

export async function run(player: Player) {
	await checkEmptyChannel(player);
}
