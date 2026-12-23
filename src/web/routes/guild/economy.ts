import { translateContext } from "@/helpers/functions.js";
import { currentJob, isJob, JOB_IDS, JOBS, knowsJob, learnJob, switchJob } from "@/helpers/jobs.js";
import {
	buyPet,
	cleanPetName,
	currentPet,
	feedPet,
	feedPrice,
	findPet,
	isFull,
	isPet,
	PET_IDS,
	petBonuses,
	PETS,
	renamePet,
	satiety,
	switchPet,
} from "@/helpers/pets.js";
import { getBotSettings, isBlacklisted } from "@/services/bot-settings/index.js";
import useClient from "@/utils/use-client.js";
import { FastifyInstance, FastifyRequest } from "fastify";
import { fail, isOwner, send } from "../../utils.js";

const getMember = (req: FastifyRequest) => useClient().getMemberData(req.guild.id, req.session.user!.id);

const serialize = async (req: FastifyRequest) => {
	const memberData = await getMember(req);
	const job = currentJob(memberData);
	const activePet = currentPet(memberData)?.kind;

	return {
		money: memberData.money,
		level: memberData.level,
		jobs: JOB_IDS.map(id => {
			const { emoji, price, level, pay } = JOBS[id];

			return { id, emoji, price, level, pay, known: knowsJob(memberData, id), active: id === job };
		}),
		pets: PET_IDS.map(id => {
			const { emoji, price, level, food } = PETS[id];
			const pet = findPet(memberData, id);
			const owned = pet && {
				name: pet.name,
				satiety: satiety(pet),
				fedUntil: pet.fedUntil,
				full: isFull(pet),
				feedPrice: feedPrice(pet),
			};

			return {
				id,
				emoji,
				price,
				level,
				food,
				bonuses: petBonuses(id).map(([type, percent]) => ({ type, percent })),
				active: id === activePet,
				owned: owned ?? null,
			};
		}),
	};
};

export default async function economyRoutes(fastify: FastifyInstance) {
	fastify.addHook("preHandler", async (req, reply) => {
		const userId = req.session.user!.id;
		const member = await req.guild.members.fetch(userId).catch(() => null);
		if (!member) return fail(reply, 404, "You're not on this server");
		if (req.method === "GET") return;

		// The same limits commands have
		if (isBlacklisted("user", userId) || isBlacklisted("guild", req.guild.id))
			return fail(reply, 403, await translateContext(req.guild, "misc:BLACKLISTED"));

		const { maintenance } = getBotSettings();
		if (maintenance.enabled && !isOwner(userId))
			return fail(
				reply,
				503,
				await translateContext(
					req.guild,
					maintenance.message ? "misc:MAINTENANCE_MESSAGE" : "misc:MAINTENANCE",
					{
						message: maintenance.message,
					},
				),
			);
	});

	fastify.get("/economy", async (req, reply) => send(reply, await serialize(req)));

	fastify.post("/economy/jobs/:jobId/learn", async (req, reply) => {
		const { jobId } = req.params as { jobId: string };
		if (!isJob(jobId)) return fail(reply, 404, "Job not found");

		const memberData = await getMember(req);
		if (knowsJob(memberData, jobId)) return fail(reply, 409, "You already know this job");

		const job = await translateContext(req.guild, `economy/jobs:NAMES:${jobId}`);
		const label = await translateContext(req.guild, "economy/jobs:TRANSACTION", { job });
		if (!(await learnJob(memberData, jobId, label))) return fail(reply, 400, "Not enough credits or level");

		return send(reply, await serialize(req));
	});

	fastify.post("/economy/jobs/:jobId/select", async (req, reply) => {
		const { jobId } = req.params as { jobId: string };
		if (!isJob(jobId)) return fail(reply, 404, "Job not found");

		if (!(await switchJob(await getMember(req), jobId))) return fail(reply, 400, "You haven't learned this job");

		return send(reply, await serialize(req));
	});

	fastify.post("/economy/pets/:petId/buy", async (req, reply) => {
		const { petId } = req.params as { petId: string };
		if (!isPet(petId)) return fail(reply, 404, "Pet not found");

		const memberData = await getMember(req);
		if (findPet(memberData, petId)) return fail(reply, 409, "You already have this pet");

		const pet = await translateContext(req.guild, `economy/pets:NAMES:${petId}`);
		const label = await translateContext(req.guild, "economy/pets:TRANSACTION_BUY", { pet });
		if (!(await buyPet(memberData, petId, label))) return fail(reply, 400, "Not enough credits or level");

		return send(reply, await serialize(req));
	});

	fastify.post("/economy/pets/:petId/select", async (req, reply) => {
		const { petId } = req.params as { petId: string };
		const memberData = await getMember(req);
		if (!isPet(petId) || !findPet(memberData, petId)) return fail(reply, 404, "Pet not found");

		await switchPet(memberData, petId);

		return send(reply, await serialize(req));
	});

	fastify.post("/economy/pets/:petId/feed", async (req, reply) => {
		const { petId } = req.params as { petId: string };
		const memberData = await getMember(req);
		const pet = isPet(petId) && findPet(memberData, petId);
		if (!pet) return fail(reply, 404, "Pet not found");
		if (isFull(pet)) return fail(reply, 409, "The pet is full");

		const name = await translateContext(req.guild, `economy/pets:NAMES:${pet.kind}`);
		const label = await translateContext(req.guild, "economy/pets:TRANSACTION_FEED", { pet: name });
		if (!(await feedPet(memberData, pet, feedPrice(pet), label))) return fail(reply, 400, "Not enough credits");

		return send(reply, await serialize(req));
	});

	fastify.put("/economy/pets/:petId/name", async (req, reply) => {
		const { petId } = req.params as { petId: string };
		const name = (req.body as { name?: unknown } | undefined)?.name;
		if (typeof name !== "string") return fail(reply, 400, "Name must be a string");

		const memberData = await getMember(req);
		if (!isPet(petId) || !findPet(memberData, petId)) return fail(reply, 404, "Pet not found");

		await renamePet(memberData, petId, cleanPetName(name));

		return send(reply, await serialize(req));
	});
}
