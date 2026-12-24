import { saveInviter } from "@/helpers/community/invites.js";
import { restoreCustomRole } from "@/helpers/economy/custom-role.js";
import { giveAutoroles, sendGreeting } from "@/helpers/messages/greetings.js";
import { recordActivity } from "@/services/activity-stats/index.js";
import { GuildMember } from "discord.js";

export const data = {
	name: "guildMemberAdd",
	once: false,
};

export async function run(member: GuildMember) {
	if (member.user.bot) return;

	recordActivity(member.guild.id, "join");
	void saveInviter(member);

	await Promise.all([sendGreeting(member, "welcome"), sendGreeting(member, "dm")]);

	// Roles can't be given before the member accepts the server rules, guildMemberUpdate handles that
	if (member.pending) return;

	await giveAutoroles(member);
	await restoreCustomRole(member);
}
