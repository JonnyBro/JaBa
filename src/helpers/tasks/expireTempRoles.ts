import { isUnknownMember } from "@/helpers/community/invites.js";
import logger from "@/helpers/logger.js";
import TempRoleModel from "@/models/TempRoleModel.js";
import { CronTaskData } from "@/types.js";
import useClient from "@/utils/use-client.js";

const RETRY_DELAY = 60 * 60 * 1000;

export const data: CronTaskData = {
	name: "expireTempRoles",
	task: async () => {
		const client = useClient();
		const expired = await TempRoleModel.find({ expiresAt: { $lte: new Date() } }).lean();

		for (const entry of expired) {
			const guild = client.guilds.cache.get(entry.guildId);
			// During a Discord outage the server is here, but its roles aren't
			if (guild && !guild.available) continue;

			// Postponed first, so after a failure or a restart the role is tried again.
			// Nothing is postponed if the member has just extended it
			const retryAt = new Date(Date.now() + RETRY_DELAY);
			const { modifiedCount } = await TempRoleModel.updateOne(
				{ _id: entry._id, expiresAt: entry.expiresAt },
				{ expiresAt: retryAt },
			);
			if (!modifiedCount) continue;

			try {
				const member = await guild?.members.fetch(entry.userId);
				if (member?.roles.cache.has(entry.roleId)) await member.roles.remove(entry.roleId, "Shop role expired");
			} catch (error) {
				// Members who left already lost the role
				if (!isUnknownMember(error)) {
					logger.warn(
						`[Shop] Can't remove temp role ${entry.roleId} from ${entry.userId}:`,
						(error as Error).message,
					);
					continue;
				}
			}

			await TempRoleModel.deleteOne({ _id: entry._id, expiresAt: retryAt });
		}
	},
	schedule: "* * * * *",
};
