import { cancelLottery, drawNow, moveLottery } from "@/helpers/economy/lottery.js";
import { translateContext } from "@/helpers/functions.js";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { logAction } from "../../audit.js";
import { getSendableChannel } from "../../channels.js";
import { getEconomy } from "../../economy.js";
import { requireMember } from "../../member.js";
import { fail, send } from "../../utils.js";

const ACTIONS = { draw: drawNow, cancel: cancelLottery };

const failNotRunning = async (req: FastifyRequest, reply: FastifyReply) =>
	fail(reply, 409, await translateContext(req.guild, "economy/lottery:ERRORS:NOT_RUNNING"));

export default async function lotteryRoutes(fastify: FastifyInstance) {
	// The answer is the admin's own economy tab
	fastify.addHook("preHandler", requireMember);

	for (const [name, run] of Object.entries(ACTIONS))
		fastify.post(`/economy/lottery/${name}`, async (req, reply) => {
			if (!(await run(req.guild))) return failNotRunning(req, reply);

			await logAction(req, req.guild.id, { action: `lottery.${name}` });

			return send(reply, await getEconomy(req));
		});

	fastify.put("/economy/lottery/channel", async (req, reply) => {
		const channel = getSendableChannel(req.guild, (req.body as { channelId?: unknown } | undefined)?.channelId);
		if (!channel) return fail(reply, 400, "Pick a channel the bot can send messages to");

		if (!(await moveLottery(req.guild.id, channel.id))) return failNotRunning(req, reply);

		await logAction(req, req.guild.id, { action: "lottery.move", details: { channelId: channel.id } });

		return send(reply, await getEconomy(req));
	});
}
