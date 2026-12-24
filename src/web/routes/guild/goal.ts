import {
	cancelGoal,
	createGoal,
	GOAL_LIMITS,
	GoalInput,
	MAX_GOAL_TEXT,
	MAX_GOAL_TITLE,
	moveGoal,
} from "@/helpers/economy/goal.js";
import { translateContext } from "@/helpers/functions.js";
import { isSelfRole } from "@/helpers/messages/role-buttons.js";
import { DAY } from "@/helpers/economy/shop.js";
import { Guild } from "discord.js";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { logAction } from "../../audit.js";
import { getSendableChannel } from "../../channels.js";
import { getEconomy } from "../../economy.js";
import { requireMember } from "../../member.js";
import { getAssignableRoles } from "../../roles.js";
import { fail, send } from "../../utils.js";

const failWith = async (req: FastifyRequest, reply: FastifyReply, error: "NOT_RUNNING" | "EXISTS") =>
	fail(reply, 409, await translateContext(req.guild, `economy/goal:ERRORS:${error}`));

const parseGoal = (guild: Guild, body: Record<string, unknown>): GoalInput | string => {
	const title = typeof body.title === "string" ? body.title.trim() : "";
	if (!title || title.length > MAX_GOAL_TITLE) return `Title must be 1-${MAX_GOAL_TITLE} characters`;

	const text = typeof body.text === "string" ? body.text.trim() : "";
	if (text.length > MAX_GOAL_TEXT) return `Reward text must be up to ${MAX_GOAL_TEXT} characters`;

	const channel = getSendableChannel(guild, body.channelId);
	if (!channel) return "Pick a channel the bot can send messages to";

	const isIn = (key: keyof typeof GOAL_LIMITS, value: unknown): value is number =>
		Number.isInteger(value) && (value as number) >= GOAL_LIMITS[key][0] && (value as number) <= GOAL_LIMITS[key][1];

	for (const key of ["target", "share"] as const)
		if (!isIn(key, body[key])) return `${key} must be a whole number from ${GOAL_LIMITS[key].join(" to ")}`;

	if (body.days !== null && !isIn("days", body.days)) return `days must be from ${GOAL_LIMITS.days.join(" to ")}`;

	const percent = body.percent ?? 0;
	if (percent !== 0 && (!isIn("percent", percent) || !isIn("rewardDays", body.rewardDays)))
		return `The bonus can be up to ${GOAL_LIMITS.percent[1]}% for up to ${GOAL_LIMITS.rewardDays[1]} days`;

	const roleId = typeof body.roleId === "string" ? body.roleId : null;
	if (roleId && !isSelfRole(guild.roles.cache.get(roleId))) return "The bot can't give this role";

	if (!percent && !roleId && !text) return "The goal needs a reward";

	return {
		title,
		channelId: channel.id,
		target: body.target as number,
		share: body.share as number,
		endsAt: body.days === null ? null : new Date(Date.now() + (body.days as number) * DAY),
		reward: {
			percent: percent as number,
			days: percent ? (body.rewardDays as number) : 0,
			roleId,
			text: text || null,
		},
	};
};

export default async function goalRoutes(fastify: FastifyInstance) {
	// The answer is the admin's own economy tab
	fastify.addHook("preHandler", requireMember);

	/** Roles a goal can give, staff ones aren't there */
	fastify.get("/economy/goal/roles", async (req, reply) =>
		send(
			reply,
			getAssignableRoles(req.guild).filter(({ id }) => isSelfRole(req.guild.roles.cache.get(id))),
		),
	);

	fastify.post("/economy/goal", async (req, reply) => {
		const goal = parseGoal(req.guild, (req.body ?? {}) as Record<string, unknown>);
		if (typeof goal === "string") return fail(reply, 400, goal);

		if (!(await createGoal(req.guild, goal))) return failWith(req, reply, "EXISTS");

		await logAction(req, req.guild.id, { action: "goal.create", target: { id: req.guild.id, name: goal.title } });

		return send(reply, await getEconomy(req), 201);
	});

	fastify.put("/economy/goal/channel", async (req, reply) => {
		const channel = getSendableChannel(req.guild, (req.body as { channelId?: unknown } | undefined)?.channelId);
		if (!channel) return fail(reply, 400, "Pick a channel the bot can send messages to");

		if (!(await moveGoal(req.guild.id, channel.id))) return failWith(req, reply, "NOT_RUNNING");

		await logAction(req, req.guild.id, { action: "goal.move", details: { channelId: channel.id } });

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/goal/cancel", async (req, reply) => {
		if (!(await cancelGoal(req.guild))) return failWith(req, reply, "NOT_RUNNING");

		await logAction(req, req.guild.id, { action: "goal.cancel" });

		return send(reply, await getEconomy(req));
	});
}
