import logger from "@/helpers/logger.js";
import AuditLogModel from "@/models/AuditLogModel.js";
import { FastifyRequest } from "fastify";
import { avatarUrl } from "./utils.js";

type AuditEntry = {
	action: string;
	target?: { id: string; name: string } | null;
	details?: Record<string, unknown>;
};

export type AuditActor = { id: string; name: string; avatar: string | null };

export const getActor = (req: FastifyRequest): AuditActor => {
	const user = req.session.user!;

	return { id: user.id, name: user.globalName || user.username, avatar: avatarUrl(user.id, user.avatar) };
};

export const writeAudit = async (guildId: string, actor: AuditActor, { action, target, details }: AuditEntry) => {
	await AuditLogModel.create({
		guildId,
		actorId: actor.id,
		actorName: actor.name,
		actorAvatar: actor.avatar,
		action,
		targetId: target?.id ?? null,
		targetName: target?.name ?? null,
		details: details ?? {},
	}).catch(error => logger.warn(`[Dashboard] Failed to write the audit log of ${guildId}:`, error));
};

export const logAction = (req: FastifyRequest, guildId: string, entry: AuditEntry) =>
	writeAudit(guildId, getActor(req), entry);
