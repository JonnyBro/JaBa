import {
	areOptionsValid,
	cleanOptions,
	createPoll,
	endPoll,
	MAX_POLL_DURATION,
	MAX_POLL_OPTION,
	MAX_POLL_OPTIONS,
	MAX_POLL_QUESTION,
	MIN_POLL_DURATION,
	tally,
} from "@/helpers/community/polls.js";
import logger from "@/helpers/logger.js";
import PollModel, { IPollSchema } from "@/models/PollModel.js";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Types } from "mongoose";
import { logAction } from "../../audit.js";
import { getSendableChannel } from "../../channels.js";
import { getPeople } from "../../people.js";
import { fail, send } from "../../utils.js";

const LIST_LIMIT = 50;
const VOTERS_LIMIT = 100;
const MINUTE = 60 * 1000;

const getPoll = async (req: FastifyRequest, reply: FastifyReply) => {
	const { pollId } = req.params as { pollId: string };
	const poll = Types.ObjectId.isValid(pollId)
		? await PollModel.findOne({ _id: pollId, guildId: req.guild.id }).lean()
		: null;
	if (!poll) fail(reply, 404, "Poll not found");

	return poll;
};

/** Hidden results stay hidden here too, until the poll ends */
const showsResults = (poll: IPollSchema) => poll.ended || !poll.hidden;

export default async function pollsRoutes(fastify: FastifyInstance) {
	fastify.get("/polls", async (req, reply) => {
		const guild = req.guild;
		const polls = await PollModel.find({ guildId: guild.id }).sort({ _id: -1 }).limit(LIST_LIMIT).lean();
		const people = await getPeople(
			guild,
			polls.map(poll => poll.authorId),
		);

		return send(
			reply,
			polls.map(poll => {
				const counts = tally(poll);

				return {
					id: poll._id.toString(),
					question: poll.question,
					options: poll.options.map((text, i) => ({ text, votes: showsResults(poll) ? counts[i] : null })),
					channel: guild.channels.cache.get(poll.channelId)?.name ?? null,
					url: poll.messageId
						? `https://discord.com/channels/${guild.id}/${poll.channelId}/${poll.messageId}`
						: null,
					author: people.get(poll.authorId)?.name ?? poll.authorId,
					voters: Object.keys(poll.votes).length,
					votersVisible: !poll.anonymous && showsResults(poll),
					anonymous: poll.anonymous,
					multiple: poll.multiple,
					hidden: poll.hidden,
					endsAt: poll.endsAt.getTime(),
					ended: poll.ended,
				};
			}),
		);
	});

	fastify.get("/polls/:pollId/voters", async (req, reply) => {
		const poll = await getPoll(req, reply);
		if (!poll) return;
		if (poll.anonymous || !showsResults(poll)) return fail(reply, 403, "Votes are hidden in this poll");

		const votes = Object.entries(poll.votes);
		const options = poll.options.map((text, i) => {
			const ids = votes.filter(([, choices]) => choices.includes(i)).map(([id]) => id);

			return { text, total: ids.length, ids: ids.slice(0, VOTERS_LIMIT) };
		});
		const people = await getPeople(
			req.guild,
			options.flatMap(option => option.ids),
		);

		return send(
			reply,
			options.map(({ text, total, ids }) => ({ text, total, voters: ids.map(id => people.get(id)!) })),
		);
	});

	fastify.post("/polls", async (req, reply) => {
		const body = (req.body ?? {}) as Record<string, unknown>;

		const channel = getSendableChannel(req.guild, body.channelId);
		if (!channel) return fail(reply, 400, "Pick a channel the bot can send messages to");

		const question = typeof body.question === "string" ? body.question.trim() : "";
		if (!question || question.length > MAX_POLL_QUESTION)
			return fail(reply, 400, `The question must be 1-${MAX_POLL_QUESTION} characters long`);

		const lines = Array.isArray(body.options) ? body.options : [];
		const options = cleanOptions(lines.filter((line): line is string => typeof line === "string"));
		if (!areOptionsValid(options))
			return fail(
				reply,
				400,
				`There must be 2 to ${MAX_POLL_OPTIONS} different options, up to ${MAX_POLL_OPTION} characters each`,
			);

		const duration = Number(body.minutes) * MINUTE;
		if (!(duration >= MIN_POLL_DURATION && duration <= MAX_POLL_DURATION))
			return fail(reply, 400, "The duration must be from 1 minute to 30 days");

		const input = {
			question,
			options,
			duration,
			anonymous: body.anonymous === true,
			multiple: body.multiple === true,
			hidden: body.hidden === true,
		};
		const created = await createPoll(channel, req.guild.id, req.session.user!.id, input).catch(error => {
			logger.warn(`[Polls] Can't post a poll in ${req.guild.id}:`, error.message);
			return null;
		});
		if (!created) return fail(reply, 400, "Couldn't post the poll in that channel");

		await logAction(req, req.guild.id, {
			action: "poll.create",
			target: { id: created.id, name: question },
			details: { messageUrl: created.url },
		});

		return send(reply, { url: created.url }, 201);
	});

	fastify.post("/polls/:pollId/end", async (req, reply) => {
		const poll = await getPoll(req, reply);
		if (!poll) return;

		const id = poll._id.toString();
		if (!(await endPoll(id))) return fail(reply, 400, "This poll has already ended");

		await logAction(req, req.guild.id, { action: "poll.end", target: { id, name: poll.question } });

		return send(reply, { ok: true });
	});

	fastify.delete("/polls/:pollId", async (req, reply) => {
		const poll = await getPoll(req, reply);
		if (!poll) return;

		await PollModel.deleteOne({ _id: poll._id });

		const channel = req.guild.channels.cache.get(poll.channelId);
		if (poll.messageId && channel?.isTextBased()) await channel.messages.delete(poll.messageId).catch(() => {});

		await logAction(req, req.guild.id, {
			action: "poll.delete",
			target: { id: poll._id.toString(), name: poll.question },
		});

		return send(reply, { ok: true });
	});
}
