import { getDevGuildIds, replyError } from "@/helpers/functions.js";
import { BuiltInValidationParams } from "@/types.js";
import { ChannelType } from "discord.js";

export default async function ({ interaction, targetCommand, client }: BuiltInValidationParams) {
	if (interaction.isAutocomplete()) return;

	if (!targetCommand.options?.devOnly) return;
	if (!interaction.isRepliable()) return;

	if (interaction.channel?.type === ChannelType.DM) {
		await replyError(interaction, "misc:DEV_SERVERS_ONLY", null, {
			ephemeral: true,
		});

		return true;
	}

	if (interaction.inGuild() && !getDevGuildIds().includes(interaction.guildId)) {
		await replyError(interaction, "misc:DEV_SERVERS_ONLY", null, {
			ephemeral: true,
		});

		return true;
	}

	if (interaction.user.id !== client.configService.get<string>("OWNER")) {
		await replyError(interaction, "misc:DEVELOPER_ONLY", null, {
			ephemeral: true,
		});

		return true;
	}
}
