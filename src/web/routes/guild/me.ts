import { getRanks } from "@/helpers/economy/economy.js";
import { getXpForNextLevel } from "@/helpers/functions.js";
import { getStyle } from "@/helpers/profile/style.js";
import { getWarnSettings, isActive, shortId } from "@/helpers/moderation/warns.js";
import WarnModel from "@/models/WarnModel.js";
import useClient from "@/utils/use-client.js";
import { FastifyInstance } from "fastify";
import { fail, send } from "../../utils.js";

export default async function meRoutes(fastify: FastifyInstance) {
	fastify.get("/me", async (req, reply) => {
		const client = useClient();
		const guild = req.guild;
		const userId = req.session.user!.id;

		const member = await guild.members.fetch(userId).catch(() => null);
		if (!member) return fail(reply, 404, "You're not on this server");

		const [memberData, userData, ranks, warns, warnSettings] = await Promise.all([
			client.getMemberData(guild.id, userId),
			client.getUserData(userId),
			getRanks(guild, userId),
			WarnModel.find({ guildId: guild.id, userId, removedAt: null }).sort({ createdAt: -1 }).lean(),
			getWarnSettings(guild.id),
		]);

		return send(reply, {
			displayName: member.displayName,
			hasCard: !!getStyle(memberData).background,
			avatar: member.displayAvatarURL({ size: 256 }),
			joinedAt: member.joinedTimestamp,
			level: memberData.level,
			exp: memberData.exp,
			nextLevelExp: getXpForNextLevel(memberData.level),
			ranks,
			activity: {
				voice: memberData.voiceMinutes,
				stream: memberData.streamMinutes,
				camera: memberData.cameraMinutes,
				invites: memberData.invites,
			},
			warns: warns
				.filter(warn => isActive(warn, warnSettings))
				.map(warn => ({ id: shortId(warn), reason: warn.reason, createdAt: warn.createdAt.getTime() })),
			registeredAt: memberData.registeredAt,
			rep: userData.rep,
		});
	});
}
