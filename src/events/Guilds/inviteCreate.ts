import { rememberInvite } from "@/helpers/community/invites.js";
import { Invite } from "discord.js";

export const data = {
	name: "inviteCreate",
	once: false,
};

export const run = (invite: Invite) => {
	if (invite.guild) rememberInvite(invite.guild.id, invite);
};
