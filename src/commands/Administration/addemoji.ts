import { createT, editReplyError, editReplySuccess, getLocalizedDesc } from "@/helpers/functions.js";
import { checkAddress } from "@/helpers/game-servers/game-servers.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import {
	ApplicationCommandOptionType,
	ApplicationIntegrationType,
	InteractionContextType,
	MessageFlags,
	PermissionsBitField,
} from "discord.js";

const MAX_SIZE = 256 * 1024;
const DOWNLOAD_TIMEOUT = 10_000;

export const data: CommandData = {
	name: "addemoji",
	...getLocalizedDesc("administration/addemoji:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall],
	default_member_permissions: String(PermissionsBitField.Flags.ManageGuildExpressions),
	contexts: [InteractionContextType.Guild],
	options: [
		{
			name: "string",
			...getLocalizedDesc("administration/addemoji:LINK_OR_EMOJI"),
			type: ApplicationCommandOptionType.String,
			required: true,
		},
		{
			name: "name",
			...getLocalizedDesc("common:NAME"),
			type: ApplicationCommandOptionType.String,
		},
	],
};

const download = async (url: URL) => {
	if (await checkAddress(url.hostname)) return null;

	// A redirect could lead back to the bot's own network, past the check above
	const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT) });
	if (!res.ok || !res.body) return null;

	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of res.body) {
		size += chunk.length;
		if (size > MAX_SIZE) return null;

		chunks.push(chunk);
	}

	return Buffer.concat(chunks);
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const string = interaction.options.getString("string", true);
	const isEmoji = string.match(/<(a?):(\w+):(\d+)>/i);
	const name = interaction.options.getString("name") ?? isEmoji?.[2];
	const link = isEmoji
		? `https://cdn.discordapp.com/emojis/${isEmoji[3]}.${isEmoji[1] ? "gif" : "webp"}?size=128`
		: string;

	if (!name) return await editReplyError(interaction, "administration/addemoji:MISSING_NAME");
	if (!/^https?:\/\//i.test(link) || !URL.canParse(link))
		return await editReplyError(interaction, "administration/addemoji:INVALID_LINK");

	const attachment = await download(new URL(link)).catch(() => null);
	if (!attachment) return await editReplyError(interaction, "administration/addemoji:DOWNLOAD_FAILED");

	const t = createT(interaction, "administration/addemoji");
	try {
		const emoji = await interaction.guild?.emojis.create({ name, attachment });

		if (!emoji)
			return await editReplyError(interaction, "administration/addemoji:ERROR", {
				name,
				error: await t("misc:NO_BOT_PERMS"),
			});

		return await editReplySuccess(interaction, "administration/addemoji:SUCCESS", {
			emoji: emoji.toString(),
		});
	} catch (error) {
		await editReplyError(interaction, "administration/addemoji:ERROR", { name, error });
	}
};
