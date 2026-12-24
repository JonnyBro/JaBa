import { formatCredits, giveCredits, takeCredits } from "@/helpers/economy/economy.js";
import { checkBet, getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { editReplyError, getLocalizedDesc, translateContext } from "@/helpers/functions.js";
import {
	evaluate,
	FREE_SPIN_MULTIPLIER,
	FREE_SPINS,
	FreeSpinsResult,
	Grid,
	isWinningCell,
	PAYLINES,
	PAYTABLE,
	playFreeSpins,
	REELS,
	ROWS,
	SCATTER_PAYS,
	spinGrid,
	SpinResult,
	STRIPS,
	SYMBOLS,
	toCredits,
} from "@/helpers/economy/slots.js";
import { BET_LIMITS } from "@/models/GuildModel.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import { componentRouter } from "@/utils/component-router.js";
import { createContainer, createFooter, createSeparator, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	ApplicationCommandOptionType,
	ApplicationIntegrationType,
	ButtonBuilder,
	ButtonInteraction,
	ButtonStyle,
	ChatInputCommandInteraction,
	InteractionContextType,
	MessageFlags,
} from "discord.js";

const client = useClient();

const SLOTS_ID = "ECO_SLOTS";
// Not "ECO_SLOTS..." on purpose, the router matches ids by substring and would send it to the spin handler
const PAYTABLE_ID = "SLOTS_PAYTABLE";
const [MIN_BET, MAX_BET] = BET_LIMITS;
const FRAME_DELAY = 650;
const BONUS_DELAY = 1800;
/** How long the whole grid stays before only the winning symbols are left */
const WIN_DELAY = 1000;
const DIMMED = "⬛";
// Multipliers of the bet for the win banners
const WIN_TIERS = [
	[100, "EPIC"],
	[50, "MEGA"],
	[20, "BIG"],
] as const;

type Context = {
	t: (key: string, args?: Record<string, unknown>) => Promise<string>;
	/** Numbers in the format of the server language, the same as in formatCredits */
	num: (n: number) => string;
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const clampBet = (bet: number, min = MIN_BET, max = MAX_BET) => Math.min(max, Math.max(min, Math.round(bet)));

export const data: CommandData = {
	name: "slots",
	...getLocalizedDesc("economy/slots:DESCRIPTION"),
	// eslint-disable-next-line camelcase
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
	options: [
		{
			name: "bet",
			...getLocalizedDesc("economy/slots:BET"),
			type: ApplicationCommandOptionType.Integer,
			required: true,
			// eslint-disable-next-line camelcase
			min_value: MIN_BET,
			// eslint-disable-next-line camelcase
			max_value: MAX_BET,
		},
	],
};

/** With `win` only the symbols that won stay visible */
const renderGrid = (grid: Grid, win?: SpinResult) =>
	Array.from({ length: ROWS }, (_, row) =>
		Array.from({ length: REELS }, (_, reel) =>
			win && !isWinningCell(win, reel, row) ? DIMMED : SYMBOLS[grid[reel][row]],
		).join("  "),
	).join("\n");

/** Reels from `stopped` on are still spinning and show random symbols */
const spinningGrid = (final: Grid, stopped: number): Grid =>
	final.map((reel, i) =>
		i < stopped
			? reel
			: Array.from({ length: ROWS }, () => STRIPS[i][Math.floor(Math.random() * STRIPS[i].length)]),
	);

const lineSummary = async (spin: SpinResult, bet: number, { t, num }: Context) =>
	(
		await Promise.all(
			spin.lines.map(async line =>
				t("economy/slots:LINE", {
					line: line.line,
					name: await t(`economy/slots:LINE_NAMES:${line.line}`),
					symbol: SYMBOLS[line.symbol],
					count: line.count,
					win: num(toCredits(line.win, bet)),
				}),
			),
		)
	).join("\n");

type Frame = {
	grid: Grid;
	/** Dims everything that isn't a part of this win */
	win?: SpinResult;
	bet: number;
	userId: string;
	body?: string;
	result?: string;
	footer?: string;
	/** Range of the bets on the buttons, no buttons without it */
	bets?: [min: number, max: number];
};

const buildMessage = async (
	{ grid, win, bet, userId, body, result, footer, bets: range }: Frame,
	{ t, num }: Context,
) => {
	const container = createContainer()
		.addTextDisplayComponents(
			createText(`## 🎰 ${await t("economy/slots:TITLE")}`),
			createText(`-# ${await t("economy/slots:BET_INFO", { bet: num(bet), lines: PAYLINES.length })}`),
		)
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(createText(renderGrid(grid, win)));

	if (body) container.addSeparatorComponents(createSeparator()).addTextDisplayComponents(createText(body));
	if (result) container.addTextDisplayComponents(createText(result));

	if (range) {
		// Each button spins right away with the bet written on it
		const bets = [...new Set([clampBet(bet / 2, ...range), bet, clampBet(bet * 2, ...range)])];

		container.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				...bets.map(target =>
					new ButtonBuilder()
						.setCustomId(`${SLOTS_ID}:${userId}:${target}`)
						.setEmoji("🎰")
						.setLabel(num(target))
						.setStyle(target === bet ? ButtonStyle.Primary : ButtonStyle.Secondary),
				),
				new ButtonBuilder()
					.setCustomId(`${PAYTABLE_ID}:${bet}`)
					.setEmoji("📜")
					.setLabel(await t("economy/slots:PAYTABLE"))
					.setStyle(ButtonStyle.Secondary),
			),
		);
	}

	if (footer) container.addTextDisplayComponents(createFooter(footer));

	return { flags: MessageFlags.IsComponentsV2 as const, components: [container], allowedMentions: { parse: [] } };
};

const resultText = async (
	credits: number,
	bet: number,
	{ t }: Context,
	interaction: ButtonInteraction | ChatInputCommandInteraction,
) => {
	if (!credits) return `### ${await t("economy/slots:NO_WIN")}`;

	const tier = WIN_TIERS.find(([multiplier]) => credits >= bet * multiplier);
	const banner = tier ? `🔥 **${tier[1]} WIN** 🔥\n` : "";

	return `${banner}### ${await t("economy/slots:WIN", { credits: await formatCredits(interaction, credits) })}`;
};

const bonusText = async (bonus: FreeSpinsResult, bet: number, { t, num }: Context) => {
	const best = bonus.spins.reduce((a, b) => (b.win > a.win ? b : a));

	return [
		`**${await t("economy/slots:BONUS_RESULT", {
			spins: bonus.spins.length,
			multiplier: FREE_SPIN_MULTIPLIER,
			win: num(toCredits(bonus.win, bet)),
		})}**`,
		best.win ? `${await t("economy/slots:BEST_SPIN")}\n${renderGrid(best.grid, best)}` : "",
	]
		.filter(Boolean)
		.join("\n");
};

const play = async (interaction: ButtonInteraction | ChatInputCommandInteraction, bet: number) => {
	const ctx: Context = {
		t: (key, args) => translateContext(interaction, key, args),
		num: n => n.toLocaleString(interaction.guildLocale ?? "en-US"),
	};
	const { t, num } = ctx;
	const userId = interaction.user.id;

	const refusal = await checkBet(interaction, "slots", bet);
	if (refusal) {
		if (interaction.isButton())
			await interaction.reply({ content: await t(refusal.key, refusal.args), flags: MessageFlags.Ephemeral });
		else await editReplyError(interaction, refusal.key, refusal.args);

		return;
	}

	const { minBet, maxBet } = (await getEconomySettings(interaction.guildId!)).slots;
	const memberData = await client.getMemberData(interaction.guildId!, userId);

	if (!(await takeCredits(memberData, bet))) {
		const args = { credits: await formatCredits(interaction, bet) };

		if (interaction.isButton())
			await interaction.reply({
				content: await t("economy/slots:NOT_ENOUGH", args),
				flags: MessageFlags.Ephemeral,
			});
		else await editReplyError(interaction, "economy/slots:NOT_ENOUGH", args);

		return;
	}

	const spin = evaluate(spinGrid());
	const bonus = spin.freeSpins ? playFreeSpins(spin.freeSpins) : null;
	const credits = toCredits(spin.win + (bonus?.win ?? 0), bet);
	if (credits) await giveCredits(memberData, credits);

	recordCredits(interaction.guildId!, "slots", -bet);
	recordCredits(interaction.guildId!, "slots", credits);

	const frame = (grid: Grid, extra: Partial<Frame> = {}) => buildMessage({ grid, bet, userId, ...extra }, ctx);
	const show = async (message: Awaited<ReturnType<typeof frame>>, first = false) => {
		if (first && interaction.isButton()) await interaction.update(message);
		else await interaction.editReply(message);
	};

	await show(await frame(spinningGrid(spin.grid, 0), { footer: await t("economy/slots:SPINNING") }), true);

	for (const stopped of [2, 4]) {
		await sleep(FRAME_DELAY);
		await show(await frame(spinningGrid(spin.grid, stopped), { footer: await t("economy/slots:SPINNING") }));
	}

	await sleep(FRAME_DELAY);

	const lines = await lineSummary(spin, bet, ctx);
	const scatterArgs = { count: spin.scatters, win: num(toCredits(spin.scatterWin, bet)) };
	const scatter = spin.scatters >= 3 ? await t("economy/slots:SCATTER", scatterArgs) : "";
	const baseBody = [lines, scatter].filter(Boolean).join("\n");

	if (bonus) {
		const bonusArgs = { spins: spin.freeSpins, multiplier: FREE_SPIN_MULTIPLIER };

		await show(
			await frame(spin.grid, {
				body: baseBody,
				result: `## ⭐ ${await t("economy/slots:BONUS", bonusArgs)} ⭐`,
				footer: await t("economy/slots:SPINNING"),
			}),
		);
		await sleep(BONUS_DELAY);
	} else if (spin.win) {
		await show(await frame(spin.grid, { body: baseBody }));
		await sleep(WIN_DELAY);
	}

	const balance = (await client.getMemberData(interaction.guildId!, userId)).money;

	await show(
		await frame(spin.grid, {
			win: spin.win ? spin : undefined,
			body: [baseBody, bonus ? await bonusText(bonus, bet, ctx) : ""].filter(Boolean).join("\n\n") || undefined,
			result: await resultText(credits, bet, ctx, interaction),
			footer: await t("economy/slots:BALANCE", { credits: num(balance) }),
			bets: [minBet, maxBet],
		}),
	);
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply();
	await play(interaction, interaction.options.getInteger("bet", true));
};

const lineDiagram = (rows: number[]) =>
	Array.from({ length: ROWS }, (_, row) => rows.map(lineRow => (lineRow === row ? "🟩" : "⬛")).join(""));

/** All lines as small 3x5 maps, two side by side, and what each symbol pays at this bet */
const buildPaytable = async (bet: number, { t, num }: Context) => {
	const lines: string[] = [];

	for (let i = 0; i < PAYLINES.length; i += 2) {
		const pair = PAYLINES.slice(i, i + 2);
		const names = await Promise.all(
			pair.map(async (_, j) => `**${i + j + 1}** ${await t(`economy/slots:LINE_NAMES:${i + j + 1}`)}`),
		);
		const diagrams = pair.map(lineDiagram);

		lines.push(
			names.join(" | "),
			...diagrams[0].map((row, r) => [row, diagrams[1]?.[r]].filter(Boolean).join("  ")),
		);
	}

	const pays = (Object.entries(PAYTABLE) as [keyof typeof PAYTABLE, number[]][]).map(
		([symbol, multipliers]) =>
			`${SYMBOLS[symbol]} ${multipliers.map(multiplier => num(toCredits(multiplier, bet))).join(" | ")}`,
	);

	const scatter = await t("economy/slots:PAYTABLE_SCATTER", {
		three: num(bet * SCATTER_PAYS[0]),
		four: num(bet * SCATTER_PAYS[1]),
		five: num(bet * SCATTER_PAYS[2]),
		spins: FREE_SPINS,
		multiplier: FREE_SPIN_MULTIPLIER,
	});

	const container = createContainer()
		.addTextDisplayComponents(
			createText(`## 📜 ${await t("economy/slots:PAYTABLE_TITLE")}`),
			createText(`-# ${await t("economy/slots:PAYTABLE_RULE")}`),
		)
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(createText(lines.join("\n")))
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(
			createText(`**${await t("economy/slots:PAYTABLE_SYMBOLS", { bet: num(bet) })}**\n${pays.join("\n")}`),
			createText(scatter),
		);

	return {
		flags: (MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral) as MessageFlags.IsComponentsV2,
		components: [container],
		allowedMentions: { parse: [] },
	};
};

componentRouter.register(PAYTABLE_ID, async interaction => {
	if (!interaction.isButton()) return;

	const ctx: Context = {
		t: (key, args) => translateContext(interaction, key, args),
		num: n => n.toLocaleString(interaction.guildLocale ?? "en-US"),
	};

	await interaction.reply(await buildPaytable(clampBet(Number(interaction.customId.split(":")[1])), ctx));
});

componentRouter.register(SLOTS_ID, async interaction => {
	if (!interaction.isButton()) return;

	const [, userId, betText] = interaction.customId.split(":");

	if (interaction.user.id !== userId) {
		await interaction.reply({
			content: await translateContext(interaction, "economy/slots:NOT_YOURS"),
			flags: MessageFlags.Ephemeral,
		});
		return;
	}

	await play(interaction, clampBet(Number(betText)));
});
