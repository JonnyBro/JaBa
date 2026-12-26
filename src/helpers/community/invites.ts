import logger from "@/helpers/logger.js";
import InviteModel, { IInviteSchema } from "@/models/InviteModel.js";
import MemberModel from "@/models/MemberModel.js";
import useClient from "@/utils/use-client.js";
import {
	DiscordAPIError,
	Guild,
	GuildMember,
	GuildMemberFlags,
	Invite,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
} from "discord.js";

const DAY = 24 * 60 * 60 * 1000;
const MIN_ACCOUNT_AGE = 30 * DAY;
/** How long an invited member has to stay to count */
export const INVITE_DAYS = 7;

/** The join and the update of its invite come separately, but close to each other */
const EVENT_GAP = 10_000;

interface KnownInvite {
	uses: number;
	maxUses: number;
	/** Null for invites made by bots */
	inviterId: string | null;
	expiresAt: number | null;
	deletedAt: number | null;
}

const known = new Map<string, Map<string, KnownInvite>>();
/** Uses that were seen before the joins they belong to */
const early = new Map<string, { inviterId: string | null; left: number; until: number }>();
const queues = new Map<string, Promise<unknown>>();
const found = new WeakMap<GuildMember, Promise<string | null>>();

const describe = ({ uses, maxUses, inviter, inviterId, expiresTimestamp }: Invite): KnownInvite => ({
	uses: uses ?? 0,
	maxUses: maxUses ?? 0,
	inviterId: inviter?.bot ? null : inviterId,
	expiresAt: expiresTimestamp,
	deletedAt: null,
});

const fetchInvites = async (guild: Guild) => {
	const me = guild.members.me ?? (await guild.members.fetchMe());
	if (!me.permissions.has(PermissionFlagsBits.ManageGuild)) return null;

	const invites = await guild.invites.fetch({ cache: false });

	return new Map(invites.map(invite => [invite.code, describe(invite)]));
};

/** Takes the numbers to compare with when someone joins */
export const rememberInvites = async (guild: Guild) => {
	try {
		const invites = await fetchInvites(guild);
		if (invites) known.set(guild.id, invites);
	} catch (error) {
		logger.warn(`[Invites] Can't get the invites of ${guild.id}:`, (error as Error).message);
	}
};

export const rememberInvite = (guildId: string, invite: Invite) =>
	void known.get(guildId)?.set(invite.code, describe(invite));

/** The last use deletes an invite, so it's kept until the next join is checked */
export const markDeleted = (guildId: string, code: string) => {
	const invite = known.get(guildId)?.get(code);
	if (invite) invite.deletedAt = Date.now();
};

export const forgetInvites = (guildId: string) => {
	known.delete(guildId);
	early.delete(guildId);
};

/** Discord doesn't tell which invite was used, but the number of its uses grows */
const compareInvites = async (guild: Guild, joinedAt: number) => {
	const before = known.get(guild.id);
	const after = await fetchInvites(guild);
	if (!after) return null;

	known.set(guild.id, after);
	if (!before) return null;

	const used = [...after]
		.map(([code, { uses, inviterId }]) => ({ inviterId, count: uses - (before.get(code)?.uses ?? 0) }))
		.filter(({ count }) => count > 0);

	for (const [code, { uses, maxUses, inviterId, expiresAt, deletedAt }] of before) {
		if (after.has(code) || uses !== maxUses - 1) continue;
		if (expiresAt && expiresAt <= joinedAt) continue;
		if (deletedAt && deletedAt < joinedAt - EVENT_GAP) continue;
		used.push({ inviterId, count: 1 });
	}

	const spare = early.get(guild.id);
	early.delete(guild.id);

	if (!used.length && spare && spare.until > joinedAt) {
		if (spare.left > 1) early.set(guild.id, { ...spare, left: spare.left - 1 });
		return spare.inviterId;
	}
	// Two invites at once can't be told apart
	if (used.length !== 1) return null;

	const [{ inviterId, count }] = used;
	if (count > 1) early.set(guild.id, { inviterId, left: count - 1, until: joinedAt + EVENT_GAP });

	return inviterId;
};

/** Id of whoever invited the member, or null. Several listeners can ask, the check runs once */
export const findInviter = (member: GuildMember) => {
	const asked = found.get(member);
	if (asked) return asked;

	const { guild } = member;
	const joinedAt = Date.now();
	const inviter = (queues.get(guild.id) ?? Promise.resolve())
		.then(() => compareInvites(guild, joinedAt))
		.catch(error => {
			forgetInvites(guild.id);
			logger.warn(`[Invites] Can't check who invited ${member.id} to ${guild.id}:`, error.message);
			return null;
		});

	queues.set(guild.id, inviter);
	found.set(member, inviter);

	return inviter;
};

export const getSavedInviter = async (guildId: string, userId: string) =>
	(await InviteModel.findOne({ guildId, userId }).lean())?.inviterId ?? null;

const save = async (member: GuildMember) => {
	const inviterId = await findInviter(member);
	if (!inviterId || inviterId === member.id) return;

	const filter = { guildId: member.guild.id, userId: member.id };
	// Everyone counts only once
	if (await InviteModel.exists({ ...filter, counted: true })) return;

	const isNew =
		!member.flags.has(GuildMemberFlags.DidRejoin) && member.user.createdTimestamp < Date.now() - MIN_ACCOUNT_AGE;
	await InviteModel.updateOne(
		filter,
		{ $set: { inviterId, countsAt: isNew ? new Date(Date.now() + INVITE_DAYS * DAY) : null } },
		{ upsert: true },
	);
};

export const saveInviter = (member: GuildMember) =>
	save(member).catch(error =>
		logger.error(`[Invites] Can't save who invited ${member.id} to ${member.guild.id}:`, error),
	);

export const dropInviter = (guildId: string, userId: string) =>
	InviteModel.deleteOne({ guildId, userId, counted: false });

export const isUnknownMember = (error: unknown) =>
	error instanceof DiscordAPIError &&
	(error.code === RESTJSONErrorCodes.UnknownMember || error.code === RESTJSONErrorCodes.UnknownUser);

const countInvite = async (guild: Guild, { guildId, userId, inviterId, countsAt }: IInviteSchema) => {
	let member: GuildMember;
	try {
		member = await guild.members.fetch(userId);
	} catch (error) {
		// They left while the bot was offline
		if (isUnknownMember(error)) return void (await dropInviter(guildId, userId));
		throw error;
	}

	const counted = !member.flags.has(GuildMemberFlags.DidRejoin);
	const { modifiedCount } = await InviteModel.updateOne(
		{ guildId, userId, countsAt },
		{ $set: { countsAt: null, counted } },
	);
	if (modifiedCount && counted)
		await MemberModel.updateOne({ id: inviterId, guildID: guildId }, { $inc: { invites: 1 } }, { upsert: true });
};

export const countInvites = async () => {
	const { guilds } = useClient();
	const ready = await InviteModel.find({ countsAt: { $ne: null, $lte: new Date() } }).lean();

	for (const invite of ready) {
		const guild = guilds.cache.get(invite.guildId);
		if (!guild?.available) continue;

		await countInvite(guild, invite).catch(error =>
			logger.error(`[Invites] Failed to count ${invite.userId} in ${invite.guildId}:`, error),
		);
	}
};
