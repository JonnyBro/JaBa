import { unlock } from "@/lib/gingerbread-events";
import type { createSnowfield, Ledge } from "@/lib/snow";
import { shallowReactive } from "vue";

export const SNOWMAN_PARTS = 3;
const MAX_SNOWMEN = 6;
/** Balls that fall faster than this break the snowman instead */
const MAX_STACK_SPEED = 700;
const MAX_STACK_SLIDE = 300;

export interface Snowman {
	id: number;
	x: number;
	y: number;
	ledge: Ledge;
	/** Radii of the balls from the bottom up */
	radii: number[];
	/** How many of them the user has put, the rest are from the gingerbread man */
	fromUser: number;
	el: HTMLElement | null;
}

/** Middles of the balls above the ground, they sink into each other a little */
export const getMiddles = (radii: number[]) =>
	radii.reduce<number[]>(
		(middles, r, i) => [...middles, i ? middles[i - 1] + (radii[i - 1] + r) * 0.84 : r * 0.95],
		[],
	);

export const getHeight = (radii: number[]) => (getMiddles(radii).at(-1) ?? 0) + (radii.at(-1) ?? 0);

export const createSnowmen = (
	field: ReturnType<typeof createSnowfield>,
	events: { onBreak: (snowman: Snowman) => void; onBuild: () => void },
) => {
	const { ledges, balls, isOver, surfaceAt } = field;
	const snowmen = shallowReactive<Snowman[]>([]);
	let nextId = 0;

	const place = (ledge: Ledge, x: number, radii: number[], fromUser = 0) => {
		const snowman: Snowman = { id: nextId++, x, y: ledge.y, ledge, radii, fromUser, el: null };
		snowmen.push(snowman);
		return snowman;
	};

	const remove = (snowman: Snowman) => {
		const index = snowmen.indexOf(snowman);
		if (index !== -1) snowmen.splice(index, 1);
	};

	const grow = (snowman: Snowman, r: number, fromUser = 0) => {
		const index = snowmen.indexOf(snowman);
		if (index === -1) return snowman;
		// A new object, so Vue draws the new part
		const grown = { ...snowman, radii: [...snowman.radii, r], fromUser: snowman.fromUser + fromUser };
		snowmen[index] = grown;
		return grown;
	};

	const smash = (snowman: Snowman, isByUser: boolean) => {
		const { x, y, radii, ledge, fromUser } = snowman;
		getMiddles(radii).forEach((middle, i) => field.explode(x, y - middle, 8 + radii[i] / 2));
		field.pile(ledge, x, Math.min(Math.hypot(...radii), 26));
		remove(snowman);
		if (isByUser && !fromUser) unlock("demolition");
		events.onBreak(snowman);
	};

	const finish = ({ radii, fromUser }: Snowman) => {
		if (radii.length < SNOWMAN_PARTS) return;
		if (fromUser === SNOWMAN_PARTS) unlock("snowman");
		events.onBuild();
	};

	/** The user puts balls on each other, two lying ones and a snowman without a head are good for it */
	const stack = (dt: number) => {
		for (const ball of [...balls]) {
			const { x, y, r, vx, vy, fuse } = ball;
			if (ball.ledge || fuse !== null || !field.isFree(ball) || field.isCarried(ball)) continue;
			if (vy < 0 || vy > MAX_STACK_SPEED || Math.abs(vx) > MAX_STACK_SLIDE) continue;

			// Put down gently, a ball can start a bit inside the lower one
			const depth = vy < 200 ? r * 1.3 : 14;
			const isOn = (lowerX: number, lowerR: number, top: number) =>
				Math.abs(x - lowerX) < Math.max(lowerR, r) * 0.9 && y + r + vy * dt + 4 >= top && y + r <= top + depth;

			const snowman = snowmen.find(
				s => s.radii.length < SNOWMAN_PARTS && isOn(s.x, s.radii.at(-1)!, s.y - getHeight(s.radii)),
			);
			if (snowman) {
				field.remove(ball);
				finish(grow(snowman, r, 1));
				continue;
			}

			if (snowmen.length >= MAX_SNOWMEN) continue;
			const base = balls.find(
				b => b !== ball && b.ledge && field.isFree(b) && Math.abs(b.vx) < 40 && isOn(b.x, b.r, b.y - b.r),
			);
			if (!base?.ledge) continue;
			field.remove(ball);
			field.remove(base);
			place(base.ledge, base.x, [base.r, r], 2);
		}
	};

	const step = (dt: number) => {
		stack(dt);

		for (const snowman of [...snowmen]) {
			const { ledge, x, radii } = snowman;
			if (!ledges.includes(ledge) || !isOver(ledge, x)) {
				remove(snowman);
				continue;
			}

			snowman.y = surfaceAt(ledge, x);
			const middles = getMiddles(radii);
			const hit = balls.find(
				b =>
					!b.ledge &&
					field.isFree(b) &&
					!field.isCarried(b) &&
					!(b.fuse && b.fuse > 0) &&
					Math.hypot(b.vx, b.vy) > 200 &&
					middles.some((middle, i) => Math.hypot(b.x - x, b.y - (snowman.y - middle)) < b.r + radii[i] * 0.8),
			);
			if (hit) smash(snowman, hit.fuse === null);
		}
	};

	return { snowmen, place, grow, smash, step };
};
