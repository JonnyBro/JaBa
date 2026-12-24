import { editReplyError, editReplySuccess } from "@/helpers/functions.js";
import { componentRouter } from "@/utils/component-router.js";
import { MessageFlags, PermissionFlagsBits, Role } from "discord.js";

export const ROLE_BUTTON_ID = "SELF_ROLE";

/** Anyone can press the button, so roles with these permissions can't be given out by it */
const STAFF_PERMISSIONS = [
	PermissionFlagsBits.Administrator,
	PermissionFlagsBits.ManageGuild,
	PermissionFlagsBits.ManageRoles,
	PermissionFlagsBits.ManageChannels,
	PermissionFlagsBits.ManageMessages,
	PermissionFlagsBits.ManageThreads,
	PermissionFlagsBits.ManageWebhooks,
	PermissionFlagsBits.ManageNicknames,
	PermissionFlagsBits.ManageGuildExpressions,
	PermissionFlagsBits.ManageEvents,
	PermissionFlagsBits.KickMembers,
	PermissionFlagsBits.BanMembers,
	PermissionFlagsBits.ModerateMembers,
	PermissionFlagsBits.MuteMembers,
	PermissionFlagsBits.DeafenMembers,
	PermissionFlagsBits.MoveMembers,
	PermissionFlagsBits.MentionEveryone,
	PermissionFlagsBits.ViewAuditLog,
];

export const isStaffRole = (role: Role) => role.permissions.any(STAFF_PERMISSIONS);

export const isSelfRole = (role: Role | undefined) =>
	!!role && role.id !== role.guild.id && !role.managed && role.editable && !isStaffRole(role);

componentRouter.register(ROLE_BUTTON_ID, async interaction => {
	if (!interaction.isButton() || !interaction.inCachedGuild()) return;

	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const { guild, member } = interaction;
	const role = guild.roles.cache.get(interaction.customId.split(":")[1]);

	// The role could get new permissions after the message was sent
	if (!role || !isSelfRole(role)) return void (await editReplyError(interaction, "misc:ROLE_BUTTON:UNAVAILABLE"));

	const hasRole = member.roles.cache.has(role.id);
	const changed = await (
		hasRole ? member.roles.remove(role, "Role button") : member.roles.add(role, "Role button")
	).catch(() => null);
	if (!changed) return void (await editReplyError(interaction, "misc:ROLE_BUTTON:UNAVAILABLE"));

	await editReplySuccess(interaction, `misc:ROLE_BUTTON:${hasRole ? "REMOVED" : "ADDED"}`, {
		role: role.toString(),
	});
});
