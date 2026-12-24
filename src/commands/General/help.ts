import {
	getCategoryFromPath,
	getCommandType,
	getDescriptionKey,
	getLocaleNamespace,
	isContextCommand,
} from "@/helpers/commands.js";
import { createT, editReplyError, getLocalizedDesc, shortenString, translateContext } from "@/helpers/functions.js";
import { AutocompleteProps, CommandData, SlashCommandProps } from "@/types.js";
import { createContainer, createFooter, createSeparator, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	ApplicationCommandOptionType,
	ApplicationCommandType,
	ApplicationIntegrationType,
	ButtonBuilder,
	ButtonStyle,
	CollapsibleBuilder,
	CollapsibleItemBuilder,
	Interaction,
	InteractionContextType,
	MessageFlags,
	PermissionsBitField,
} from "discord.js";

const client = useClient();

// Discord allows 4000 characters of text per message, the rest is left for the title and the footer
const MAX_CATEGORIES_TEXT = 3700;

export const data: CommandData = {
	name: "help",
	...getLocalizedDesc("general/help:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall],
	contexts: [InteractionContextType.BotDM, InteractionContextType.Guild, InteractionContextType.PrivateChannel],
	options: [
		{
			name: "command",
			...getLocalizedDesc("common:COMMAND"),
			type: ApplicationCommandOptionType.String,
			autocomplete: true,
		},
		{
			name: "ephemeral",
			...getLocalizedDesc("misc:EPHEMERAL_RESPONSE"),
			type: ApplicationCommandOptionType.Boolean,
		},
	],
};

type Command = (typeof client.commands)[number];

const getDescription = (interaction: Interaction, cmd: Command) =>
	translateContext(interaction, getDescriptionKey(cmd));

const getDisplayName = async (interaction: Interaction, cmd: Command) =>
	isContextCommand(cmd)
		? translateContext(interaction, `${getLocaleNamespace(cmd)}:CONTEXT_NAME`)
		: `/${cmd.data.name}`;

const getVisibleCommands = (interaction: Interaction) => {
	const isOwner = interaction.user.id === client.configService.get<string>("OWNER");

	return client.commands.filter(cmd => isOwner || !cmd.options?.devOnly);
};

const groupByCategory = (interaction: Interaction) => {
	const grouped = new Map<string, typeof client.commands>();

	for (const cmd of getVisibleCommands(interaction)) {
		const category = getCategoryFromPath(cmd.filePath);
		if (!grouped.has(category)) grouped.set(category, []);
		grouped.get(category)!.push(cmd);
	}

	return grouped;
};

const toV2 = (container: ReturnType<typeof createContainer>) => ({
	flags: MessageFlags.IsComponentsV2 as const,
	components: [container],
});

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply({
		flags: interaction.options.getBoolean("ephemeral") ? MessageFlags.Ephemeral : undefined,
	});

	const inputCommand = interaction.options.getString("command");

	if (inputCommand) {
		const cmd = getVisibleCommands(interaction).find(c => c.data.name === inputCommand);
		if (!cmd) return editReplyError(interaction, "general/help:NOT_FOUND", { command: inputCommand });

		return interaction.editReply(await buildCommandHelp(interaction, cmd));
	}

	await interaction.editReply(await buildCategoryPanel(interaction));
};

async function buildCategories(interaction: Interaction) {
	const t = createT(interaction, "general/help");
	const contextTitle = `**${await t("CONTEXT_MENU")}**`;

	const categories = await Promise.all(
		Array.from(groupByCategory(interaction), async ([category, cmds]) => ({
			label: `${await t(`CATEGORIES:${category}`)} (${cmds.length})`,
			commands: await Promise.all(
				cmds.map(async cmd => ({
					isContext: isContextCommand(cmd),
					name: await getDisplayName(interaction, cmd),
					description: await getDescription(interaction, cmd),
				})),
			),
		})),
	);

	const build = (maxDescription: number) =>
		categories.map(({ label, commands }) => {
			const toLines = (isContext: boolean) =>
				commands
					.filter(cmd => cmd.isContext === isContext)
					.map(cmd => `**${cmd.name}** - ${shortenString(cmd.description, maxDescription)}`);
			const contextLines = toLines(true);

			return {
				label,
				text: [...toLines(false), ...(contextLines.length ? [contextTitle, ...contextLines] : [])].join("\n"),
			};
		});

	let maxDescription = 100;
	let result = build(maxDescription);
	while (maxDescription > 20 && result.reduce((sum, { text }) => sum + text.length, 0) > MAX_CATEGORIES_TEXT)
		result = build((maxDescription -= 10));

	return result;
}

async function buildCategoryPanel(interaction: Interaction) {
	const t = createT(interaction, "general/help");

	const items = (await buildCategories(interaction)).map(({ label, text }) =>
		new CollapsibleItemBuilder().setLabel(label).addTextDisplayComponents(createText(text)),
	);

	const container = createContainer()
		.addTextDisplayComponents(createText(`## ${await t("TITLE", { name: client.user.username })}`))
		.addCollapsibleComponents(new CollapsibleBuilder().addItems(items));

	const dashboardUrl = client.configService.get<string>("DASHBOARD_URL");
	if (dashboardUrl)
		container.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setLabel(await t("DASHBOARD"))
					.setEmoji("🌐")
					.setStyle(ButtonStyle.Link)
					.setURL(`${dashboardUrl.replace(/\/$/, "")}/commands`),
			),
		);

	container.addTextDisplayComponents(createFooter(await t("INFO")));

	return toV2(container);
}

const toCodeLines = (text: string, prefix: string) =>
	text
		.split("\n")
		.filter(Boolean)
		.map(line => `\`${prefix}${line}\``)
		.join("\n");

async function getUsageLines(interaction: Interaction, cmd: Command, displayName: string) {
	const t = createT(interaction, "general/help");
	const title = `**${await t("FIELD_USAGE")}**`;

	if (isContextCommand(cmd)) {
		const key =
			getCommandType(cmd) === ApplicationCommandType.User
				? "general/help:CONTEXT_USAGE_USER"
				: "general/help:CONTEXT_USAGE_MESSAGE";

		return [title, await t(key, { name: displayName })];
	}

	const namespace = getLocaleNamespace(cmd);
	const name = cmd.data.name;

	return [
		title,
		toCodeLines(await t(`${namespace}:USAGE`), `/${name} `) || (await t("misc:NO_ARGS")),
		"",
		`**${await t("FIELD_EXAMPLES")}**`,
		toCodeLines(await t(`${namespace}:EXAMPLES`), "/") || `\`/${name}\``,
	];
}

async function buildCommandHelp(interaction: Interaction, cmd: Command) {
	const t = createT(interaction, "general/help");
	const category = getCategoryFromPath(cmd.filePath);
	const displayName = await getDisplayName(interaction, cmd);

	const guildOnly = !!cmd.data.contexts && cmd.data.contexts.every(c => c === InteractionContextType.Guild);
	const permissions = cmd.data.default_member_permissions
		? new PermissionsBitField(BigInt(cmd.data.default_member_permissions)).toArray()
		: [];
	const context = await t(guildOnly ? "GUILD_ONLY" : "NOT_GUILD_ONLY");
	const usageLines = await getUsageLines(interaction, cmd, displayName);

	const container = createContainer()
		.addTextDisplayComponents(
			createText(
				[
					`## ${displayName}`,
					`-# ${await t(`CATEGORIES:${category}`)} | ${context}`,
					await getDescription(interaction, cmd),
				].join("\n"),
			),
		)
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(
			createText(
				[
					...usageLines,
					"",
					`**${await t("FIELD_PERMISSIONS")}**`,
					permissions.map(p => `\`${p}\``).join(", ") || (await t("NO_REQUIRED_PERMISSION")),
				].join("\n"),
			),
		)
		.addTextDisplayComponents(createFooter());

	return toV2(container);
}

export const autocompleteRun = async ({ interaction }: AutocompleteProps) => {
	const query = interaction.options.getFocused().toLowerCase().trim();

	const entries = await Promise.all(
		getVisibleCommands(interaction)
			.filter(cmd => !isContextCommand(cmd))
			.map(async cmd => ({ name: cmd.data.name, description: await getDescription(interaction, cmd) })),
	);

	const results = entries
		.filter(e => e.name.includes(query) || e.description.toLowerCase().includes(query))
		.sort(
			(a, b) => Number(!a.name.includes(query)) - Number(!b.name.includes(query)) || a.name.localeCompare(b.name),
		)
		.slice(0, 25)
		.map(e => ({ name: shortenString(`/${e.name} - ${e.description}`, 100), value: e.name }));

	await interaction.respond(results);
};
