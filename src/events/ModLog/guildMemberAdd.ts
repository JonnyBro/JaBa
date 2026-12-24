import { findInviter } from "@/helpers/community/invites.js";
import { COLORS, formatUser, postModLog, timestamp } from "@/helpers/moderation/modlog.js";
import { GuildMember } from "discord.js";

export const data = {
	name: "guildMemberAdd",
	once: false,
};

export async function run(member: GuildMember) {
	await postModLog(member.guild, "memberJoin", { color: COLORS.green }, async t => {
		const inviter = member.user.bot ? null : await findInviter(member);

		return [
			`**📥 ${await t("MEMBER_JOINED", { user: formatUser(member) })}**`,
			await t("ACCOUNT_CREATED", { date: timestamp(member.user.createdTimestamp, "R") }),
			!!inviter && (await t("INVITED_BY", { user: `<@${inviter}>` })),
			`-# ${await t("MEMBER_COUNT", { count: member.guild.memberCount })} | ID: ${member.id}`,
		];
	});
}
