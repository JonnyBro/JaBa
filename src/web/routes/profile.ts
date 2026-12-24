import { findSecret, isSecret, SECRET_IDS } from "@/helpers/profile/secrets.js";
import { addRemind, MAX_REMIND_AHEAD_MS, MAX_REMIND_MESSAGE, MAX_REMINDS, removeRemind } from "@/helpers/reminds.js";
import { isTimeZone } from "@/helpers/repeat.js";
import MemberModel from "@/models/MemberModel.js";
import { REMIND_REPEATS } from "@/models/UserModel.js";
import useClient from "@/utils/use-client.js";
import { FastifyInstance } from "fastify";
import { fail, requireUser, send } from "../utils.js";

const MAX_BIO = 500;
// Same limit as the /birthdate command, about 80 years
const MAX_AGE_MS = 2.523e12;

const parseBirthdate = (value: unknown) => {
	const { day, month, year } = (value ?? {}) as { day?: unknown; month?: unknown; year?: unknown };
	const [d, m, y] = [Number(day), Number(month), Number(year)];
	if (![d, m, y].every(Number.isInteger)) return null;

	const date = new Date(y, m - 1, d);
	// Noon is the same day in every timezone
	date.setHours(13);

	if (date.getDate() !== d || date.getMonth() !== m - 1 || date.getFullYear() !== y) return null;
	if (date.getTime() > Date.now() || date.getTime() < Date.now() - MAX_AGE_MS) return null;

	return date.getTime();
};

export default async function profileRoutes(fastify: FastifyInstance) {
	fastify.addHook("preHandler", requireUser);

	fastify.get("/api/users/me/profile", async (req, reply) => {
		const client = useClient();
		const userId = req.session.user!.id;
		const [userData, members] = await Promise.all([
			client.getUserData(userId),
			MemberModel.find({ id: userId }).lean(),
		]);

		const servers = members
			.map(m => ({ data: m, guild: client.guilds.cache.get(m.guildID) }))
			.filter(({ guild }) => guild)
			.map(({ data, guild }) => ({
				id: guild!.id,
				name: guild!.name,
				icon: guild!.iconURL({ size: 64 }),
				money: data.money ?? 0,
				bank: data.bank ?? 0,
				level: data.level ?? 0,
				exp: data.exp ?? 0,
			}))
			.sort((a, b) => b.money + b.bank - (a.money + a.bank));

		return send(reply, {
			rep: userData.rep,
			bio: userData.bio,
			birthdate: userData.birthdate,
			hideAge: userData.hideAge,
			registeredAt: userData.registeredAt,
			secrets: { found: userData.secrets.filter(isSecret), total: SECRET_IDS.length },
			reminds: [...userData.reminds].sort((a, b) => a.sendAt - b.sendAt),
			servers,
		});
	});

	fastify.patch("/api/users/me/profile", async (req, reply) => {
		const body = (req.body ?? {}) as { bio?: unknown; birthdate?: unknown; hideAge?: unknown };
		const userData = await useClient().getUserData(req.session.user!.id);

		if (body.bio !== undefined) {
			if (body.bio !== null && (typeof body.bio !== "string" || body.bio.length > MAX_BIO))
				return fail(reply, 400, `The bio must be up to ${MAX_BIO} characters`);

			userData.set("bio", typeof body.bio === "string" && body.bio.trim() ? body.bio.trim() : null);
		}

		if (body.birthdate !== undefined) {
			const birthdate = body.birthdate === null ? null : parseBirthdate(body.birthdate);
			if (body.birthdate !== null && birthdate === null) return fail(reply, 400, "Invalid birthdate");

			userData.set("birthdate", birthdate);
		}

		if (body.hideAge !== undefined) userData.set("hideAge", body.hideAge === true);

		await userData.save();

		return send(reply, { bio: userData.bio, birthdate: userData.birthdate, hideAge: userData.hideAge });
	});

	fastify.post("/api/users/me/secrets/:secretId", async (req, reply) => {
		const { secretId } = req.params as { secretId: string };
		if (!isSecret(secretId)) return fail(reply, 404, "Achievement not found");

		return send(reply, { isNew: await findSecret(req.session.user!.id, secretId) });
	});

	fastify.post("/api/users/me/reminds", async (req, reply) => {
		const body = (req.body ?? {}) as Record<string, unknown>;
		const message = typeof body.message === "string" ? body.message.trim() : "";
		const sendAt = Number(body.sendAt);

		if (!message || message.length > MAX_REMIND_MESSAGE)
			return fail(reply, 400, `The message must be 1-${MAX_REMIND_MESSAGE} characters`);
		if (!Number.isFinite(sendAt) || sendAt <= Date.now() || sendAt > Date.now() + MAX_REMIND_AHEAD_MS)
			return fail(reply, 400, "Pick a time in the future");

		const remind = await addRemind(req.session.user!.id, {
			message,
			sendAt,
			repeat: REMIND_REPEATS.find(repeat => repeat === body.repeat) ?? null,
			timeZone: isTimeZone(body.timeZone) ? body.timeZone : undefined,
			language: body.language,
		});
		if (!remind) return fail(reply, 400, `You can have up to ${MAX_REMINDS} reminders`);

		return send(reply, remind);
	});

	fastify.delete("/api/users/me/reminds", async (req, reply) => {
		const { createdAt, sendAt } = req.query as { createdAt?: string; sendAt?: string };

		const removed = await removeRemind(req.session.user!.id, Number(createdAt), Number(sendAt));
		if (!removed) return fail(reply, 404, "Reminder not found");

		return send(reply, { ok: true });
	});
}
