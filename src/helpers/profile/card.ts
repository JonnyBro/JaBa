import { PROJECT_ROOT } from "@/constants/index.js";
import { BACKGROUNDS, BackgroundId, CARD_HEIGHT, CARD_WIDTH } from "@/helpers/profile/backgrounds.js";
import { createCanvas, GlobalFonts, Image, loadImage, SKRSContext2D } from "@napi-rs/canvas";
import { join } from "node:path";

export const AVATAR = { x: 160, y: CARD_HEIGHT / 2, radius: 92 };
const BAR = { x: 300, y: 214, width: 650, height: 24 };
const TITLE = { y: 98, height: 44, padding: 16 };
// The Docker image has no fonts, so the bot brings its own. It only knows Latin and Cyrillic
for (const name of ["latin", "cyrillic"])
	GlobalFonts.registerFromPath(join(PROJECT_ROOT, "assets", "fonts", `jetbrains-mono-${name}.woff2`), `Card ${name}`);
const FONT = '"Card latin", "Card cyrillic"';

const AVATAR_TIMEOUT = 5000;
const MAX_AVATARS = 100;

type DrawFrame = (ctx: SKRSContext2D, accent: string) => void;

const ring = (ctx: SKRSContext2D, style: string | CanvasGradient, width: number, offset = 0) => {
	ctx.strokeStyle = style as string;
	ctx.lineWidth = width;
	ctx.beginPath();
	ctx.arc(AVATAR.x, AVATAR.y, AVATAR.radius + offset, 0, Math.PI * 2);
	ctx.stroke();
};

const simple: DrawFrame = (ctx, accent) => ring(ctx, accent, 8, 3);

const gold: DrawFrame = ctx => {
	const { x, y, radius } = AVATAR;
	const gradient = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
	["#fff3b0", "#d99a1c", "#ffe27a", "#a86c0b", "#ffe9a0"].forEach((color, i) => gradient.addColorStop(i / 4, color));
	ring(ctx, gradient as never, 14, 5);
	ring(ctx, "#6d4506", 1.5, 13);
	ring(ctx, "#6d4506", 1.5, -2);
};

const neon: DrawFrame = (ctx, accent) => {
	ctx.save();
	ctx.shadowColor = accent;
	ctx.shadowBlur = 28;
	ring(ctx, accent, 7, 4);
	ring(ctx, accent, 7, 4);
	ctx.restore();
	ring(ctx, "#ffffff", 2.5, 4);
};

const frost: DrawFrame = ctx => {
	const { x, y, radius } = AVATAR;
	ring(ctx, "#bfe6ff", 9, 3);
	ring(ctx, "#ffffff", 2, 6);
	ctx.strokeStyle = "#ffffff";
	ctx.lineCap = "round";
	for (let i = 0; i < 10; i++) {
		const angle = (i / 10) * Math.PI * 2 + 0.2;
		const size = i % 2 ? 9 : 14;
		ctx.save();
		ctx.translate(x + Math.cos(angle) * (radius + 6), y + Math.sin(angle) * (radius + 6));
		ctx.shadowColor = "#4aa8e0";
		ctx.shadowBlur = 5;
		ctx.lineWidth = 2.5;
		for (let arm = 0; arm < 6; arm++) {
			ctx.rotate(Math.PI / 3);
			ctx.beginPath();
			ctx.moveTo(0, 0);
			ctx.lineTo(size, 0);
			ctx.moveTo(size * 0.6, 0);
			ctx.lineTo(size * 0.85, size * 0.28);
			ctx.moveTo(size * 0.6, 0);
			ctx.lineTo(size * 0.85, -size * 0.28);
			ctx.stroke();
		}
		ctx.restore();
	}
};

const rainbow: DrawFrame = ctx => {
	const gradient = ctx.createConicGradient(0, AVATAR.x, AVATAR.y);
	for (let i = 0; i <= 12; i++) gradient.addColorStop(i / 12, `hsl(${i * 30}, 95%, 60%)`);
	ring(ctx, gradient as never, 13, 5);
	ring(ctx, "rgba(255, 255, 255, 0.65)", 2, 12);
};

export const FRAMES = {
	none: { price: 0, emoji: "🚫", draw: () => {} },
	simple: { price: 2500, emoji: "⚪", draw: simple },
	neon: { price: 10_000, emoji: "💡", draw: neon },
	frost: { price: 15_000, emoji: "🧊", draw: frost },
	gold: { price: 25_000, emoji: "🏆", draw: gold },
	rainbow: { price: 40_000, emoji: "🌈", draw: rainbow },
} satisfies Record<string, { price: number; emoji: string; draw: DrawFrame }>;

export type FrameId = keyof typeof FRAMES;
export const FRAME_IDS = Object.keys(FRAMES) as FrameId[];

// The address changes together with the avatar, so nothing here gets old
const avatars = new Map<string, Image>();

const loadAvatar = async (url: string) => {
	const cached = avatars.get(url);
	if (cached) return cached;

	const response = await fetch(url, { signal: AbortSignal.timeout(AVATAR_TIMEOUT) }).catch(() => null);
	if (!response?.ok) return null;

	const image = await loadImage(await response.arrayBuffer()).catch(() => null);
	if (!image) return null;

	if (avatars.size >= MAX_AVATARS) avatars.delete(avatars.keys().next().value!);
	avatars.set(url, image);

	return image;
};

const drawAvatar = (ctx: SKRSContext2D, image: Image | null) => {
	const { x, y, radius } = AVATAR;
	ctx.save();
	ctx.beginPath();
	ctx.arc(x, y, radius, 0, Math.PI * 2);
	ctx.clip();
	ctx.fillStyle = "#2b2b31";
	ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
	if (image) ctx.drawImage(image, x - radius, y - radius, radius * 2, radius * 2);
	ctx.restore();
};

const drawBar = (ctx: SKRSContext2D, share: number, accent: string) => {
	const { x, y, width, height } = BAR;
	const rounded = (w: number) => {
		ctx.beginPath();
		ctx.roundRect(x, y, w, height, height / 2);
	};

	rounded(width);
	ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
	ctx.fill();
	ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
	ctx.lineWidth = 2;
	ctx.stroke();

	if (share <= 0) return;
	rounded(Math.max(height, width * Math.min(share, 1)));
	ctx.fillStyle = accent;
	ctx.fill();
};

const drawLabel = (ctx: SKRSContext2D, text: string, font: string, side: "left" | "right") => {
	ctx.font = `${font} ${FONT}`;
	ctx.textAlign = side;
	const x = side === "left" ? BAR.x + 6 : BAR.x + BAR.width - 6;
	const y = BAR.y - 14;

	// The outline keeps white text readable on snow and sakura
	ctx.lineJoin = "round";
	ctx.lineWidth = 7;
	ctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
	ctx.strokeText(text, x, y);
	ctx.fillStyle = "#ffffff";
	ctx.fillText(text, x, y);
};

/** Sits above the level, the plate makes it look like a badge */
const drawTitle = (ctx: SKRSContext2D, text: string, accent: string) => {
	ctx.font = `600 26px ${FONT}`;
	ctx.textAlign = "left";

	ctx.beginPath();
	ctx.roundRect(BAR.x, TITLE.y, ctx.measureText(text).width + TITLE.padding * 2, TITLE.height, 10);
	ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
	ctx.fill();
	ctx.strokeStyle = accent;
	ctx.lineWidth = 2.5;
	ctx.stroke();

	ctx.fillStyle = "#ffffff";
	ctx.fillText(text, BAR.x + TITLE.padding, TITLE.y + 31);
};

export interface CardOptions {
	background: BackgroundId;
	frame: FrameId;
	color: string;
	avatarUrl: string;
	title: string | null;
	/** How much of the level is done, from 0 to 1 */
	progress: number;
	level: string;
	exp: string;
}

/** Names stay out of the picture, the font doesn't have the unusual letters and emojis people put there */
export const drawCard = async ({ background, frame, color, avatarUrl, title, progress, level, exp }: CardOptions) => {
	const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
	const ctx = canvas.getContext("2d");
	const avatar = await loadAvatar(avatarUrl);

	BACKGROUNDS[background].draw(ctx, color);
	drawBar(ctx, progress, color);
	if (title) drawTitle(ctx, title, color);
	drawLabel(ctx, level, "700 38px", "left");
	drawLabel(ctx, exp, "500 26px", "right");
	drawAvatar(ctx, avatar);
	FRAMES[frame].draw(ctx, color);

	return canvas.encode("webp", 90);
};
