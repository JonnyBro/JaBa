import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { giveCredits, takeCredits } from "@/helpers/economy/economy.js";
import { DAY, withLock } from "@/helpers/economy/shop.js";
import logger from "@/helpers/logger.js";
import { isStaffRole } from "@/helpers/messages/role-buttons.js";
import CustomRoleModel, { ICustomRoleSchema } from "@/models/CustomRoleModel.js";
import MemberModel, { RoleStyle } from "@/models/MemberModel.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import useClient from "@/utils/use-client.js";
import { Guild, GuildMember, PermissionFlagsBits, Role } from "discord.js";
import { Types } from "mongoose";

export const MAX_ROLE_NAME = 32;

const MAX_GUILD_ROLES = 250;
const RETRY_DELAY = 60 * 60 * 1000;
const UNIQUE_ERROR = 11000;

type CustomRoleEntry = ICustomRoleSchema & { _id: Types.ObjectId };
export type CustomRole = { entry: CustomRoleEntry; role: Role };

type RoleError =
	"BUSY" | "DISABLED" | "BAD_NAME" | "NAME_TAKEN" | "HAS_ROLE" | "NOT_FOUND" | "LIMIT" | "UNAVAILABLE" | "NOT_ENOUGH";
export type RoleResult = { ok: true } | { ok: false; error: RoleError };

const fail = (error: RoleError): RoleResult => ({ ok: false, error });

const lock = async (member: GuildMember, fn: () => Promise<RoleResult>) => {
	const result = await withLock(`${member.guild.id}:${member.id}`, fn);

	return result === "BUSY" ? fail("BUSY") : result;
};

const cleanRoleName = (name: string) =>
	name
		// Invisible characters, except the joiner that emojis are made with
		.replace(/[^\P{C}\u200d]/gu, "")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, MAX_ROLE_NAME)
		.trim();

const comparable = (name: string) => name.normalize("NFKC").toLowerCase().replace(/^@/, "").trim();

/** Nobody should be able to buy a copy of a role like "Moderator" */
const checkName = (guild: Guild, name: string, ownRoleId?: string): RoleError | null => {
	if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(name)) return "BAD_NAME";

	const taken = guild.roles.cache.some(role => role.id !== ownRoleId && comparable(role.name) === comparable(name));

	return taken ? "NAME_TAKEN" : null;
};

// Discord treats black as "no color"
const roleColors = (color: number) => ({ primaryColor: color || 0x000001 });

const rememberStyle = async ({ guild, id }: GuildMember, { name, color }: RoleStyle) => {
	const roleStyle = { name, color: roleColors(color).primaryColor };

	await MemberModel.updateOne({ guildID: guild.id, id }, { $set: { roleStyle } }).catch(error => {
		logger.warn(`[Custom role] Can't remember the role of ${id} in ${guild.id}:`, error.message);
	});
};

export const findCustomRole = async (guild: Guild, userId: string): Promise<CustomRole | null> => {
	const entry = await CustomRoleModel.findOne({ guildId: guild.id, userId }).lean();
	if (!entry) return null;

	const role = guild.roles.cache.get(entry.roleId);
	if (role) return { entry, role };

	// An admin deleted the role
	await CustomRoleModel.deleteOne({ _id: entry._id });

	return null;
};

const countCustomRoles = async (guild: Guild) => {
	const entries = await CustomRoleModel.find({ guildId: guild.id }, { roleId: 1 }).lean();

	return entries.filter(entry => guild.roles.cache.has(entry.roleId)).length;
};

/**
 * Members get the color of their highest colored role, so the new one goes right above it.
 * It stays below all staff roles, otherwise moderators couldn't punish its owner
 */
const raiseRole = async (role: Role, member: GuildMember) => {
	const others = member.roles.cache.filter(other => other.id !== role.id && other.colors.primaryColor);
	const staff = member.guild.roles.cache.filter(other => !other.managed && isStaffRole(other));

	const highest = Math.max(0, ...others.map(other => other.position));
	const ceiling = Math.min(
		member.guild.members.me!.roles.highest.position,
		...staff.filter(other => other.id !== member.guild.id).map(other => other.position),
	);
	const position = Math.min(highest, ceiling - 1);

	if (position > role.position) await role.setPosition(position);
};

export const buyCustomRole = (member: GuildMember, style: RoleStyle, label: string) =>
	lock(member, async () => {
		const { guild } = member;
		const settings = (await getEconomySettings(guild.id)).role;
		if (!settings.enabled) return fail("DISABLED");
		if (await findCustomRole(guild, member.id)) return fail("HAS_ROLE");

		const name = cleanRoleName(style.name);
		const nameError = checkName(guild, name);
		if (nameError) return fail(nameError);

		if (guild.roles.cache.size >= MAX_GUILD_ROLES || (await countCustomRoles(guild)) >= settings.limit)
			return fail("LIMIT");
		if (!guild.members.me?.permissions.has(PermissionFlagsBits.ManageRoles)) return fail("UNAVAILABLE");

		const memberData = await useClient().getMemberData(guild.id, member.id);
		if (!(await takeCredits(memberData, settings.price, label))) return fail("NOT_ENOUGH");

		let role: Role | undefined;
		try {
			role = await guild.roles.create({
				name,
				colors: roleColors(style.color),
				// Without this the role would copy the permissions of @everyone
				permissions: [],
				reason: `Custom role of ${member.user.username}`,
			});
			await member.roles.add(role);
			await CustomRoleModel.create({
				guildId: guild.id,
				userId: member.id,
				roleId: role.id,
				expiresAt: new Date(Date.now() + settings.days * DAY),
			});
		} catch (error) {
			logger.warn(`[Custom role] Can't create a role in ${guild.id}:`, error);
			await role?.delete().catch(() => null);
			await giveCredits(memberData, settings.price, label);

			return fail((error as { code?: unknown }).code === UNIQUE_ERROR ? "HAS_ROLE" : "UNAVAILABLE");
		}

		recordCredits(guild.id, "role", -settings.price);
		await rememberStyle(member, { name, color: style.color });

		await raiseRole(role, member).catch(error => {
			logger.warn(`[Custom role] Can't move the role ${role.id} in ${guild.id}:`, error.message);
		});

		return { ok: true };
	});

export const editCustomRole = (member: GuildMember, style: RoleStyle) =>
	lock(member, async () => {
		if (!(await getEconomySettings(member.guild.id)).role.enabled) return fail("DISABLED");

		const custom = await findCustomRole(member.guild, member.id);
		if (!custom) return fail("NOT_FOUND");

		const name = cleanRoleName(style.name);
		const nameError = checkName(member.guild, name, custom.role.id);
		if (nameError) return fail(nameError);

		const edited = await custom.role
			.edit({ name, colors: roleColors(style.color), reason: `Changed by ${member.user.username}` })
			.catch(() => null);

		if (!edited) return fail("UNAVAILABLE");

		await rememberStyle(member, { name, color: style.color });

		return { ok: true };
	});

export const extendCustomRole = (member: GuildMember, label: string) =>
	lock(member, async () => {
		const settings = (await getEconomySettings(member.guild.id)).role;
		if (!settings.enabled) return fail("DISABLED");

		const custom = await findCustomRole(member.guild, member.id);
		if (!custom) return fail("NOT_FOUND");

		const memberData = await useClient().getMemberData(member.guild.id, member.id);
		if (!(await takeCredits(memberData, settings.price, label))) return fail("NOT_ENOUGH");

		const { _id, expiresAt } = custom.entry;
		const from = Math.max(expiresAt.getTime(), Date.now());
		const extended = await CustomRoleModel.updateOne(
			{ _id, expiresAt },
			{ expiresAt: new Date(from + settings.days * DAY) },
		);

		// It expired a moment ago
		if (!extended.modifiedCount) {
			await giveCredits(memberData, settings.price, label);
			return fail("NOT_FOUND");
		}

		recordCredits(member.guild.id, "role", -settings.price);

		return { ok: true };
	});

/** Gives the paid role back to a member who left the server and returned */
export const restoreCustomRole = async (member: GuildMember) => {
	const custom = await findCustomRole(member.guild, member.id);
	if (!custom || member.roles.cache.has(custom.role.id)) return;

	await member.roles.add(custom.role, "Custom role").catch(error => {
		logger.warn(`[Custom role] Can't give the role back in ${member.guild.id}:`, error.message);
	});
};

export const expireCustomRoles = async () => {
	const { guilds } = useClient();
	const expired = await CustomRoleModel.find({ expiresAt: { $lte: new Date() } }).lean();

	for (const entry of expired) {
		const guild = guilds.cache.get(entry.guildId);
		// During a Discord outage the server is here, but its roles aren't
		if (guild && !guild.available) continue;

		// Nothing is deleted if the member has just extended the role
		const { deletedCount } = await CustomRoleModel.deleteOne({ _id: entry._id, expiresAt: entry.expiresAt });
		const role = guild?.roles.cache.get(entry.roleId);
		if (!deletedCount || !role) continue;

		try {
			await role.delete("Custom role expired");
		} catch (error) {
			logger.warn(
				`[Custom role] Can't delete the role ${role.id} in ${entry.guildId}:`,
				(error as Error).message,
			);
			// Fails if the member has already bought another one
			await CustomRoleModel.create({ ...entry, expiresAt: new Date(Date.now() + RETRY_DELAY) }).catch(() => null);
		}
	}
};
