import { markDeleted } from "@/helpers/community/invites.js";
import { Invite } from "discord.js";

export const data = {
	name: "inviteDelete",
	once: false,
};

export const run = (invite: Invite) => {
	if (invite.guild) markDeleted(invite.guild.id, invite.code);
};
