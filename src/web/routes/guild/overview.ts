import { FastifyInstance } from "fastify";
import { checkGuild } from "../../guild-check.js";
import { send } from "../../utils.js";

export default async function overviewRoutes(fastify: FastifyInstance) {
	fastify.get("/overview", async (req, reply) => send(reply, await checkGuild(req.guild)));
}
