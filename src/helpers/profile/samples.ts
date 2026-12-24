import { BACKGROUNDS, BackgroundId, CARD_HEIGHT, CARD_WIDTH } from "@/helpers/profile/backgrounds.js";
import { AVATAR, FrameId, FRAMES } from "@/helpers/profile/card.js";
import { createCanvas } from "@napi-rs/canvas";

const SAMPLE_COLOR = "#5865f2";
const FRAME_SIZE = 260;

const samples = new Map<string, Promise<Buffer>>();

const remember = (key: string, draw: () => Promise<Buffer>) => {
	const known = samples.get(key);
	if (known) return known;

	const sample = draw();
	samples.set(key, sample);

	return sample;
};

/** Small pictures for the dashboard, the same for everyone, so each is drawn once */
export const sampleBackground = (id: BackgroundId) =>
	remember(`background:${id}`, () => {
		const canvas = createCanvas(CARD_WIDTH / 2, CARD_HEIGHT / 2);
		const ctx = canvas.getContext("2d");
		ctx.scale(0.5, 0.5);
		BACKGROUNDS[id].draw(ctx, SAMPLE_COLOR);

		return canvas.encode("webp", 85);
	});

export const sampleFrame = (id: FrameId) =>
	remember(`frame:${id}`, () => {
		const canvas = createCanvas(FRAME_SIZE / 2, FRAME_SIZE / 2);
		const ctx = canvas.getContext("2d");
		ctx.scale(0.5, 0.5);
		ctx.translate(FRAME_SIZE / 2 - AVATAR.x, FRAME_SIZE / 2 - AVATAR.y);
		ctx.fillStyle = "#3a3a42";
		ctx.beginPath();
		ctx.arc(AVATAR.x, AVATAR.y, AVATAR.radius, 0, Math.PI * 2);
		ctx.fill();
		FRAMES[id].draw(ctx, SAMPLE_COLOR);

		return canvas.encode("webp", 90);
	});
