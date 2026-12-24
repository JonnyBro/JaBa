import { SKRSContext2D } from "@napi-rs/canvas";

export const CARD_WIDTH = 1000;
export const CARD_HEIGHT = 280;

const W = CARD_WIDTH;
const H = CARD_HEIGHT;

type Draw = (ctx: SKRSContext2D, accent: string) => void;

/** The same numbers every time, otherwise the stars would jump on every /profile */
const createRandom = (seed: number) => () => {
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const fill = (ctx: SKRSContext2D, colors: string[], angle: "down" | "across" = "down") => {
	const gradient = angle === "down" ? ctx.createLinearGradient(0, 0, 0, H) : ctx.createLinearGradient(0, 0, W, H);
	colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
	ctx.fillStyle = gradient;
	ctx.fillRect(0, 0, W, H);
};

const glow = (ctx: SKRSContext2D, x: number, y: number, radius: number, color: string, alpha = 1) => {
	const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
	gradient.addColorStop(0, color);
	gradient.addColorStop(0.35, `${color}70`);
	gradient.addColorStop(0.7, `${color}1c`);
	gradient.addColorStop(1, `${color}00`);
	ctx.globalAlpha = alpha;
	ctx.fillStyle = gradient;
	ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
	ctx.globalAlpha = 1;
};

const circle = (ctx: SKRSContext2D, x: number, y: number, radius: number) => {
	ctx.beginPath();
	ctx.arc(x, y, radius, 0, Math.PI * 2);
	ctx.fill();
};

const stars = (ctx: SKRSContext2D, count: number, seed: number, maxY = H) => {
	const random = createRandom(seed);
	ctx.fillStyle = "#ffffff";
	for (let i = 0; i < count; i++) {
		ctx.globalAlpha = 0.25 + random() * 0.75;
		circle(ctx, random() * W, random() * maxY, 0.5 + random() ** 3 * 2.2);
	}
	ctx.globalAlpha = 1;
};

/** A ridge made of a few sine waves, filled down to the bottom */
const ridge = (ctx: SKRSContext2D, base: number, size: number, seed: number, color: string, sharp = false) => {
	const phase = createRandom(seed)() * 100;
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.moveTo(0, H);
	for (let x = 0; x <= W; x += sharp ? 5 : 10) {
		const wave = sharp
			? Math.abs(((x / 170 + phase) % 2) - 1) * 0.65 + Math.abs(((x / 67 + phase * 1.7) % 2) - 1) * 0.35
			: (Math.sin(x / 120 + phase) + Math.sin(x / 53 + phase * 2) * 0.4 + 1.4) / 2.8;
		ctx.lineTo(x, base - wave * size);
	}
	ctx.lineTo(W, H);
	ctx.fill();
};

const plain: Draw = (ctx, accent) => {
	fill(ctx, ["#1b1b1f", "#26262c"], "across");
	glow(ctx, W, 0, 420, accent, 0.45);
};

const sunset: Draw = ctx => {
	fill(ctx, ["#2b1055", "#a3376a", "#ff7e5f", "#feb47b"]);
	glow(ctx, 680, 215, 210, "#fff1c1", 0.75);
	ctx.fillStyle = "#ffe9a8";
	circle(ctx, 680, 215, 52);
	ridge(ctx, 250, 45, 3, "#5a1f4a");
	ridge(ctx, 280, 45, 8, "#2a0f33");
};

const ocean: Draw = ctx => {
	fill(ctx, ["#5ec4ea", "#a5e3f5", "#d8f3f7"]);
	glow(ctx, 790, 60, 170, "#ffffff", 0.9);
	["#3aa0cf", "#2583b8", "#17669b", "#0c4a78"].forEach((color, i) => ridge(ctx, 170 + i * 32, 34, 20 + i, color));
};

const starry: Draw = ctx => {
	fill(ctx, ["#05060f", "#0e1433", "#1d2450"]);
	stars(ctx, 260, 4);
	glow(ctx, 840, 75, 120, "#cfd8ff", 0.45);
	ctx.fillStyle = "#eef1ff";
	circle(ctx, 840, 75, 32);
	ctx.fillStyle = "#0a0e25";
	circle(ctx, 855, 66, 29);
};

const snow: Draw = ctx => {
	fill(ctx, ["#5b7fa6", "#9dbdd8", "#dfeaf3"]);
	ridge(ctx, 240, 110, 5, "#b9cfe2", true);
	ridge(ctx, 265, 50, 14, "#e6eef6");
	ridge(ctx, 285, 45, 17, "#ffffff");
	const random = createRandom(9);
	ctx.fillStyle = "#ffffff";
	for (let i = 0; i < 170; i++) {
		ctx.globalAlpha = 0.4 + random() * 0.6;
		circle(ctx, random() * W, random() * H, 1 + random() * 3);
	}
	ctx.globalAlpha = 1;
};

const grid: Draw = (ctx, accent) => {
	fill(ctx, ["#0b0614", "#1a0b2e", "#0b0614"]);
	const horizon = 150;
	glow(ctx, W / 2 + 150, horizon, 330, accent, 0.6);
	ctx.strokeStyle = accent;
	ctx.lineWidth = 1.5;
	ctx.globalAlpha = 0.75;
	for (let i = -24; i <= 24; i++) {
		ctx.beginPath();
		ctx.moveTo(W / 2 + 150 + i * 28, horizon);
		ctx.lineTo(W / 2 + 150 + i * 190, H);
		ctx.stroke();
	}
	for (let i = 0; i < 9; i++) {
		const y = horizon + (H - horizon) * (i / 8) ** 2;
		ctx.beginPath();
		ctx.moveTo(0, y);
		ctx.lineTo(W, y);
		ctx.stroke();
	}
	ctx.globalAlpha = 1;
	stars(ctx, 70, 31, horizon - 10);
};

const mountains: Draw = ctx => {
	fill(ctx, ["#264653", "#e76f51", "#f4a261"]);
	glow(ctx, 610, 150, 230, "#ffd9a0", 0.7);
	ridge(ctx, 225, 125, 2, "#7d4f5b", true);
	ridge(ctx, 260, 105, 11, "#4a3547", true);
	ridge(ctx, 290, 80, 23, "#231c2b", true);
};

const forest: Draw = ctx => {
	fill(ctx, ["#0f2b2a", "#2d6a5a", "#a9d3ab"]);
	glow(ctx, 720, 170, 240, "#eaffd0", 0.6);
	const layers = [
		{ color: "#3f7d68", size: 85, base: 235, step: 38, seed: 6 },
		{ color: "#235347", size: 115, base: 262, step: 46, seed: 7 },
		{ color: "#0c2a25", size: 145, base: 292, step: 62, seed: 8 },
	];
	for (const { color, size, base, step, seed } of layers) {
		const random = createRandom(seed);
		ctx.fillStyle = color;
		ctx.fillRect(0, base - 8, W, H);
		for (let x = -20; x < W + 40; x += step * (0.6 + random() * 0.6)) {
			const height = size * (0.65 + random() * 0.5);
			for (let part = 0; part < 3; part++) {
				const top = base - height + (height / 3.6) * part;
				const half = height * (0.13 + part * 0.07);
				ctx.beginPath();
				ctx.moveTo(x, top);
				ctx.lineTo(x + half, top + height * 0.46);
				ctx.lineTo(x - half, top + height * 0.46);
				ctx.fill();
			}
		}
	}
};

const aurora: Draw = ctx => {
	fill(ctx, ["#040b1c", "#0a1f3a", "#123048"]);
	stars(ctx, 150, 12, 220);
	const ribbons = [
		{ color: "#3dffb0", y: 105, phase: 0 },
		{ color: "#43c6ff", y: 80, phase: 2 },
		{ color: "#b06bff", y: 125, phase: 4.4 },
	];
	for (const { color, y, phase } of ribbons)
		for (let x = 0; x < W; x += 3) {
			const top = y + Math.sin(x / 130 + phase) * 38 + Math.sin(x / 47 + phase) * 9;
			const height = 95 + Math.sin(x / 23 + phase) * 22;
			const gradient = ctx.createLinearGradient(0, top - height, 0, top + 22);
			gradient.addColorStop(0, `${color}00`);
			gradient.addColorStop(0.8, `${color}66`);
			gradient.addColorStop(1, `${color}00`);
			ctx.fillStyle = gradient;
			ctx.fillRect(x, top - height, 3, height + 22);
		}
	ridge(ctx, 285, 60, 41, "#030812", true);
};

const city: Draw = ctx => {
	fill(ctx, ["#0d0b26", "#3a1c5c", "#c2477f"]);
	stars(ctx, 60, 50, 110);
	const layers = [
		{ color: "#2c1a4d", width: 44, height: 150, lights: false, seed: 61 },
		{ color: "#120d29", width: 62, height: 125, lights: true, seed: 62 },
	];
	for (const { color, width, height, lights, seed } of layers) {
		const random = createRandom(seed);
		for (let x = -10; x < W;) {
			const w = width * (0.7 + random() * 0.7);
			const h = height * (0.4 + random() * 0.75);
			ctx.fillStyle = color;
			ctx.fillRect(x, H - h, w + 1, h);
			if (lights) {
				ctx.fillStyle = "#ffd479";
				for (let wx = x + 8; wx < x + w - 9; wx += 13)
					for (let wy = H - h + 10; wy < H - 6; wy += 16) if (random() > 0.55) ctx.fillRect(wx, wy, 6, 8);
			}
			x += w;
		}
	}
};

const sakura: Draw = ctx => {
	fill(ctx, ["#f9c5d8", "#fbdde6", "#fff3f3"], "across");
	const random = createRandom(77);
	ctx.strokeStyle = "#5b3a3f";
	ctx.lineCap = "round";
	const blossoms: [number, number][] = [];
	const branch = (x: number, y: number, angle: number, length: number, width: number) => {
		const endX = x + Math.cos(angle) * length;
		const endY = y + Math.sin(angle) * length;
		ctx.lineWidth = width;
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(endX, endY);
		ctx.stroke();
		blossoms.push([endX, endY], [(x + endX) / 2, (y + endY) / 2]);
		if (length < 26) return;
		branch(endX, endY, angle + 0.15 + random() * 0.4, length * 0.78, width * 0.7);
		branch(endX, endY, angle - 0.1 - random() * 0.35, length * 0.6, width * 0.6);
	};
	branch(W + 10, 10, Math.PI * 0.93, 125, 11);
	for (const [x, y] of blossoms)
		for (let i = 0; i < 3; i++) {
			ctx.fillStyle = ["#f58fb0", "#f7a8c1", "#fcd0de"][Math.floor(random() * 3)];
			circle(ctx, x + (random() - 0.5) * 30, y + (random() - 0.5) * 26, 4 + random() * 7);
		}
	for (let i = 0; i < 45; i++) {
		ctx.save();
		ctx.translate(random() * W, random() * H);
		ctx.rotate(random() * Math.PI);
		ctx.fillStyle = "#f58fb0";
		ctx.globalAlpha = 0.45 + random() * 0.5;
		ctx.beginPath();
		ctx.ellipse(0, 0, 6, 3, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();
	}
};

const nebula: Draw = ctx => {
	fill(ctx, ["#07040f", "#150a2b", "#090516"], "across");
	const random = createRandom(90);
	const colors = ["#7b2ff7", "#f107a3", "#2f6bf7", "#ff5e8a", "#22d3ee"];
	for (let i = 0; i < 46; i++) {
		const share = random();
		const x = share * W;
		const y = H * 0.75 - share * H * 0.5 + (random() - 0.5) * 120;
		glow(ctx, x, y, 60 + random() * 130, colors[Math.floor(random() * colors.length)], 0.2);
	}
	stars(ctx, 330, 91);
	for (const [x, y] of [
		[430, 60],
		[745, 190],
		[900, 50],
	]) {
		glow(ctx, x, y, 26, "#ffffff", 0.9);
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(x - 17, y - 0.75, 34, 1.5);
		ctx.fillRect(x - 0.75, y - 17, 1.5, 34);
	}
};

/** Plain is free for everyone, the prices grow with how much there is to look at */
export const BACKGROUNDS = {
	plain: { price: 0, emoji: "⬛", draw: plain },
	sunset: { price: 5000, emoji: "🌇", draw: sunset },
	ocean: { price: 5000, emoji: "🌊", draw: ocean },
	starry: { price: 7500, emoji: "🌙", draw: starry },
	snow: { price: 7500, emoji: "❄️", draw: snow },
	mountains: { price: 10_000, emoji: "⛰️", draw: mountains },
	forest: { price: 10_000, emoji: "🌲", draw: forest },
	grid: { price: 15_000, emoji: "🕹️", draw: grid },
	city: { price: 20_000, emoji: "🌃", draw: city },
	sakura: { price: 20_000, emoji: "🌸", draw: sakura },
	aurora: { price: 30_000, emoji: "🌌", draw: aurora },
	nebula: { price: 50_000, emoji: "🪐", draw: nebula },
} satisfies Record<string, { price: number; emoji: string; draw: Draw }>;

export type BackgroundId = keyof typeof BACKGROUNDS;
export const BACKGROUND_IDS = Object.keys(BACKGROUNDS) as BackgroundId[];
