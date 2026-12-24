import {
	answerSuggestion,
	countVotes,
	deleteSuggestion,
	MAX_RESPONSE,
	suggestionUrl,
} from "@/helpers/community/suggestions.js";
import { SuggestionSettings } from "@/models/GuildModel.js";
import SuggestionModel, { SUGGESTION_STATUSES } from "@/models/SuggestionModel.js";
import useClient from "@/utils/use-client.js";
import { PermissionFlagsBits } from "discord.js";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Types } from "mongoose";
import { logAction } from "../../audit.js";
import { getSendableChannel } from "../../channels.js";
import { getPeople } from "../../people.js";
import { fail, send } from "../../utils.js";

const PER_PAGE = 10;
const MAX_COOLDOWN = 7 * 24 * 60;
const MAX_NAME = 80;

const serialize = (settings: SuggestionSettings) => ({
	channel: settings.channel,
	threads: settings.threads,
	dm: settings.dm,
	cooldown: settings.cooldown,
});

const findStatus = (value: unknown) => SUGGESTION_STATUSES.find(status => status === value);

const getSuggestion = async (req: FastifyRequest, reply: FastifyReply) => {
	const { suggestionId } = req.params as { suggestionId: string };
	const suggestion = Types.ObjectId.isValid(suggestionId)
		? await SuggestionModel.findOne({ _id: suggestionId, guildId: req.guild.id }).lean()
		: null;
	if (!suggestion) fail(reply, 404, "Suggestion not found");

	return suggestion;
};

const toTarget = ({ _id, number, text }: { _id: Types.ObjectId; number: number; text: string }) => ({
	id: _id.toString(),
	name: `#${number} ${text.slice(0, MAX_NAME)}`,
});

export default async function suggestionsRoutes(fastify: FastifyInstance) {
	fastify.get("/suggestions/settings", async (req, reply) => {
		const guildData = await useClient().getGuildSettings(req.guild.id);

		return send(reply, serialize(guildData.plugins.suggestions));
	});

	fastify.put("/suggestions/settings", async (req, reply) => {
		const guild = req.guild;
		const body = (req.body ?? {}) as Record<string, unknown>;
		const threads = body.threads === true;

		let channel: string | null = null;
		if (body.channel) {
			const sendable = getSendableChannel(guild, body.channel);
			if (!sendable || !("threads" in sendable))
				return fail(reply, 400, "The bot can't send messages in the suggestion channel");
			if (threads && !getSendableChannel(guild, body.channel, [PermissionFlagsBits.CreatePublicThreads]))
				return fail(reply, 400, "The bot needs the Create Public Threads permission in that channel");

			channel = sendable.id;
		}

		const cooldown = body.cooldown;
		if (typeof cooldown !== "number" || !Number.isInteger(cooldown) || cooldown < 0 || cooldown > MAX_COOLDOWN)
			return fail(reply, 400, `The cooldown must be from 0 to ${MAX_COOLDOWN} minutes`);

		const guildData = await useClient().getGuildData(guild.id);
		const before = serialize(guildData.plugins.suggestions);

		guildData.set("plugins.suggestions", { channel, threads, dm: body.dm === true, cooldown });
		await guildData.save();

		const after = serialize(guildData.plugins.suggestions);
		await logAction(req, guild.id, { action: "suggestions.settings", details: { before, after } });

		return send(reply, after);
	});

	fastify.get("/suggestions", async (req, reply) => {
		const query = req.query as { page?: string; status?: string };
		const page = Math.max(Math.trunc(Number(query.page)) || 1, 1);
		const status = findStatus(query.status);
		const filter = { guildId: req.guild.id, ...(status && { status }) };

		const [suggestions, total] = await Promise.all([
			SuggestionModel.find(filter)
				.sort({ number: -1 })
				.skip((page - 1) * PER_PAGE)
				.limit(PER_PAGE)
				.lean(),
			SuggestionModel.countDocuments(filter),
		]);
		const people = await getPeople(
			req.guild,
			suggestions.flatMap(({ authorId, respondedBy }) => [authorId, respondedBy]),
		);

		return send(reply, {
			items: suggestions.map(suggestion => ({
				id: suggestion._id.toString(),
				number: suggestion.number,
				text: suggestion.text,
				author: people.get(suggestion.authorId)!,
				...countVotes(suggestion),
				status: suggestion.status,
				response: suggestion.response,
				respondedBy: suggestion.respondedBy ? people.get(suggestion.respondedBy)!.name : null,
				createdAt: suggestion.createdAt.getTime(),
				url: suggestionUrl(suggestion),
			})),
			total,
		});
	});

	fastify.post("/suggestions/:suggestionId/answer", async (req, reply) => {
		const body = (req.body ?? {}) as Record<string, unknown>;

		const status = findStatus(body.status);
		if (!status) return fail(reply, 400, "Unknown status");

		const response = typeof body.response === "string" ? body.response.trim() : "";
		if (response.length > MAX_RESPONSE)
			return fail(reply, 400, `The response can be up to ${MAX_RESPONSE} characters`);

		const suggestion = await getSuggestion(req, reply);
		if (!suggestion) return;

		const answered = await answerSuggestion(req.guild, suggestion._id, {
			status,
			response: response || null,
			userId: req.session.user!.id,
		});
		if (!answered) return fail(reply, 404, "Suggestion not found");

		await logAction(req, req.guild.id, {
			action: "suggestion.answer",
			target: toTarget(suggestion),
			details: {
				before: { status: suggestion.status, response: suggestion.response },
				after: { status, response: response || null },
			},
		});

		return send(reply, { ok: true });
	});

	fastify.delete("/suggestions/:suggestionId", async (req, reply) => {
		const suggestion = await getSuggestion(req, reply);
		if (!suggestion) return;

		await deleteSuggestion(req.guild, suggestion);
		await logAction(req, req.guild.id, { action: "suggestion.delete", target: toTarget(suggestion) });

		return send(reply, { ok: true });
	});
}
