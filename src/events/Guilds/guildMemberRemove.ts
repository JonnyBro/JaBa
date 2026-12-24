import { sendGreeting } from "@/helpers/messages/greetings.js";
import { recordActivity } from "@/services/activity-stats/index.js";
import { GuildMember, PartialGuildMember } from "discord.js";

export const data = {
	name: "guildMemberRemove",
	once: false,
};

export async function run(member: GuildMember | PartialGuildMember) {
	if (member.user.bot) return;

	recordActivity(member.guild.id, "leave");

	await sendGreeting(member, "goodbye");
}
