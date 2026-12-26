import { isSelfRole } from "@/helpers/messages/role-buttons.js";
import { Guild } from "discord.js";

/** Roles members can get by themselves, staff ones aren't there */
export const getSelfRoles = (guild: Guild) =>
	guild.roles.cache
		.filter(isSelfRole)
		.sort((a, b) => b.position - a.position)
		.map(role => ({ id: role.id, name: role.name, color: role.hexColor }));
