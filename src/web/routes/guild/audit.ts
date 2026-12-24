import AuditLogModel from "@/models/AuditLogModel.js";
import { FastifyInstance } from "fastify";
import { send } from "../../utils.js";

const MAX_PAGE_SIZE = 100;

export default async function auditRoutes(fastify: FastifyInstance) {
	fastify.get("/audit", async (req, reply) => {
		const query = req.query as { page?: string; limit?: string; types?: string; actor?: string };
		const limit = Math.min(Math.max(Number(query.limit) || 25, 1), MAX_PAGE_SIZE);
		const page = Math.max(Number(query.page) || 1, 1);

		// "economy,shop" finds "economy.settings" and "shop.create"
		const types = String(query.types ?? "")
			.split(",")
			.filter(type => /^[a-z]+$/.test(type));
		const filter = {
			guildId: req.guild.id,
			...(types.length && { action: new RegExp(`^(${types.join("|")})\\.`) }),
			...(query.actor && { actorId: String(query.actor) }),
		};

		const [items, total, actors] = await Promise.all([
			AuditLogModel.find(filter)
				.sort({ createdAt: -1 })
				.skip((page - 1) * limit)
				.limit(limit)
				.lean(),
			AuditLogModel.countDocuments(filter),
			AuditLogModel.aggregate<{ _id: string; name: string }>([
				{ $match: { guildId: req.guild.id } },
				{ $sort: { createdAt: 1 } },
				{ $group: { _id: "$actorId", name: { $last: "$actorName" } } },
				{ $sort: { name: 1 } },
			]),
		]);

		return send(reply, {
			items: items.map(({ _id, ...entry }) => ({
				id: String(_id),
				...entry,
				// Mongoose drops empty objects on save, so entries without details have no field at all
				details: entry.details ?? {},
				createdAt: entry.createdAt.getTime(),
			})),
			total,
			actors: actors.map(({ _id, name }) => ({ id: _id, name })),
		});
	});
}
