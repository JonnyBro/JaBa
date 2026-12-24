import { shallowReactive } from "vue";

/** A panel that holds snow on its top edge and breaks the balls. Coordinates are relative to the page, not to the screen */
export interface Ledge {
	id: number;
	el: HTMLElement;
	canvas: HTMLCanvasElement | null;
	x: number;
	y: number;
	width: number;
	height: number;
	/** Snow doesn't fall on a panel with another one right above it */
	hasRoof: boolean;
	depths: Float32Array;
	seed: number;
	isDirty: boolean;
}

export interface Snowball {
	id: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	r: number;
	/** null while the ball is in the air */
	ledge: Ledge | null;
	/** Panels the ball was thrown from, it can't break against them until they stop touching */
	from: Ledge[];
	/** Seconds a ball thrown at the cursor flies in front of the panels, null for other balls */
	fuse: number | null;
	/** The gingerbread man rolls it, so it picks up the balls on its way even when they are bigger */
	isPushed: boolean;
	el: HTMLElement | null;
}

export interface Panel {
	el: HTMLElement;
	hasRoof: boolean;
}

export interface Cursor {
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** The user holds or rolls a snowball */
	hasSnowball?: boolean;
}

interface Puff {
	x: number;
	y: number;
	vx: number;
	vy: number;
	r: number;
	life: number;
}

/** Space for the snow above and below the edge of a panel */
export const SNOW_ABOVE = 40;
export const SNOW_BELOW = 4;

const COLUMN = 4;
const MIN_DEPTH = 1;
const MAX_DEPTH = SNOW_ABOVE - 4;

const START_RADIUS = 3;
export const MIN_RADIUS = 5;
export const MAX_RADIUS = 40;
export const MAX_BALLS = 12;

export const GRAVITY = 1500;
const ROLL_FRICTION = 2.5;
const MAX_SPEED = 1600;
const MAX_THROW = 2200;
/** Lower than sideways, a flick of the wrist always goes up a bit and the ball would fly over the whole page */
const MAX_THROW_UP = 900;
/** Falling slower than this doesn't break the ball */
const SMASH_SPEED = 160;
/** Upward cursor speed that throws the ball into the air */
const THROW_SPEED = 250;
/** Horizontal cursor path through the snow before it turns into a ball */
const SWEEP_DISTANCE = 10;
/** Share of the picked up snow that sticks to the ball */
const STICKINESS = 0.35;
/** Seconds the snow needs to mostly cover a track or level a pile */
const SETTLE_TIME = 45;
/** The same for covering tracks in heavy snow, piles still level at the usual speed */
const HEAVY_SETTLE_TIME = 25;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

export const createSnowfield = () => {
	const ledges = shallowReactive<Ledge[]>([]);
	const balls = shallowReactive<Snowball[]>([]);
	const puffs: Puff[] = [];

	let nextId = 0;
	let led: Snowball | null = null;
	let held: Snowball | null = null;
	/** Balls in the hands of the gingerbread men, they move them themselves */
	const carried = new Set<Snowball>();
	let grip: { x: number; y: number } | null = null;
	let sweep = 0;
	let isHeavy = false;

	const setHeavy = (value: boolean) => void (isHeavy = value);

	const restDepth = ({ depths, seed, hasRoof }: Ledge, column: number) => {
		if (hasRoof) return 0;

		const x = column * COLUMN + seed;
		const fromEdge = Math.min(column, depths.length - 1 - column);
		return (5.5 + 1.2 * Math.sin(x / 38) + 0.8 * Math.sin(x / 15)) * Math.sqrt(Math.min(1, (fromEdge + 0.5) / 3));
	};

	const place = (ledge: Ledge, x: number, y: number, width: number, height: number) => {
		ledge.x = x;
		ledge.y = y;
		ledge.height = height;
		if (ledge.width === width) return;

		ledge.width = width;
		ledge.depths = new Float32Array(Math.max(2, Math.round(width / COLUMN) + 1));
		for (let i = 0; i < ledge.depths.length; i++) ledge.depths[i] = restDepth(ledge, i);
		ledge.isDirty = true;
	};

	/** New ledges are empty until they get a size from place() */
	const setPanels = (panels: Panel[]) => {
		for (let i = ledges.length - 1; i >= 0; i--) {
			if (panels.some(p => p.el === ledges[i].el)) continue;
			for (const ball of balls) if (ball.ledge === ledges[i]) ball.ledge = null;
			ledges.splice(i, 1);
		}

		for (const { el, hasRoof } of panels) {
			const known = ledges.find(l => l.el === el);
			if (known) known.hasRoof = hasRoof;
			else
				ledges.push({
					id: nextId++,
					el,
					canvas: null,
					x: 0,
					y: 0,
					width: 0,
					height: 0,
					hasRoof,
					depths: new Float32Array(2),
					seed: Math.random() * 1000,
					isDirty: true,
				});
		}
	};

	const isOver = (ledge: Ledge, x: number) => x >= ledge.x && x <= ledge.x + ledge.width;

	const depthAt = ({ x: left, depths }: Ledge, x: number) => {
		const position = clamp((x - left) / COLUMN, 0, depths.length - 1);
		const i = Math.min(Math.floor(position), depths.length - 2);
		return depths[i] + (depths[i + 1] - depths[i]) * (position - i);
	};

	/** The balls sink into the snow a little */
	const surfaceAt = (ledge: Ledge, x: number) => ledge.y - depthAt(ledge, x) * 0.6;

	const remove = (ball: Snowball) => {
		const index = balls.indexOf(ball);
		if (index !== -1) balls.splice(index, 1);
		if (led === ball) led = null;
		if (held === ball) held = null;
		carried.delete(ball);
	};

	const addSnow = (ball: Snowball, area: number) =>
		(ball.r = Math.min(MAX_RADIUS, Math.sqrt(ball.r ** 2 + area / Math.PI)));

	const collect = (ball: Snowball, ledge: Ledge, fromX: number) => {
		const distance = Math.abs(ball.x - fromX);
		if (!distance) return;

		const { depths } = ledge;
		const share = 1 - Math.exp(-distance / 6);
		const first = Math.max(0, Math.floor((Math.min(fromX, ball.x) - ball.r / 2 - ledge.x) / COLUMN));
		const last = Math.min(depths.length - 1, Math.ceil((Math.max(fromX, ball.x) + ball.r / 2 - ledge.x) / COLUMN));

		let picked = 0;
		for (let i = first; i <= last; i++) {
			const taken = Math.max(0, depths[i] - MIN_DEPTH) * share;
			depths[i] -= taken;
			picked += taken * COLUMN;
		}

		addSnow(ball, picked * STICKINESS);
		ledge.isDirty = true;
	};

	/** The snow of a ball with this radius */
	const pile = (ledge: Ledge, x: number, r: number) => {
		const spread = r * 1.1 + 2;
		const top = (Math.PI * r ** 2) / (spread * Math.sqrt(2 * Math.PI));

		for (let i = 0; i < ledge.depths.length; i++) {
			const offset = (ledge.x + i * COLUMN - x) / spread;
			ledge.depths[i] = Math.min(MAX_DEPTH, ledge.depths[i] + top * Math.exp(-(offset ** 2) / 2));
		}

		ledge.isDirty = true;
	};

	const crumble = (ball: Snowball, ledge: Ledge) => {
		pile(ledge, ball.x, ball.r);
		remove(ball);
	};

	const smash = (ball: Snowball, ledge: Ledge) => {
		const isOnTop = ball.y < ledge.y;

		for (let i = 0; i < (isOnTop ? 5 : 12) + ball.r / 2; i++)
			puffs.push({
				x: ball.x + (Math.random() - 0.5) * ball.r * 2,
				y: isOnTop ? ledge.y - 6 : ball.y + (Math.random() - 0.5) * ball.r * 2,
				vx: (Math.random() - 0.5) * 260 + ball.vx * (isOnTop ? 0.3 : -0.2),
				vy: isOnTop ? -60 - Math.random() * 180 : (Math.random() - 0.5) * 200 - ball.vy * 0.2,
				r: 0.8 + Math.random() * 1.8,
				life: 1,
			});

		if (isOnTop) crumble(ball, ledge);
		else remove(ball);
	};

	const explode = (x: number, y: number, count: number, push = 0) => {
		for (let i = 0; i < count; i++)
			puffs.push({
				x,
				y,
				vx: (Math.random() - 0.5) * 420 + push,
				vy: (Math.random() - 0.7) * 320,
				r: 1 + Math.random() * 2.2,
				life: 1,
			});
	};

	/** Breaks the ball in the air */
	const burst = (ball: Snowball) => {
		explode(ball.x, ball.y, 14 + ball.r, ball.vx * 0.2);
		remove(ball);
	};

	const isTouching = ({ x, y, r }: Snowball, ledge: Ledge) =>
		Math.hypot(x - clamp(x, ledge.x, ledge.x + ledge.width), y - clamp(y, ledge.y, ledge.y + ledge.height)) < r;

	const takeOff = (ball: Snowball) => {
		ball.from = ledges.filter(l => l === ball.ledge || isTouching(ball, l));
		ball.ledge = null;
	};

	const grab = (ball: Snowball) => {
		if (led === ball) led = null;
		carried.delete(ball);
		ball.fuse = null;
		held = ball;
		grip = null;
		ball.ledge = null;
		ball.vx = 0;
		ball.vy = 0;
	};

	const drop = (vx: number, vy: number) => {
		if (!held) return;
		const ball = held;
		held = null;

		// A ball put down a bit below the edge would fall through the panel
		const near = ledges.find(l => isOver(l, ball.x) && Math.abs(ball.y - l.y) < ball.r);
		if (near) ball.y = Math.min(ball.y, surfaceAt(near, ball.x) - ball.r);

		takeOff(ball);
		ball.vx = clamp(vx, -MAX_THROW, MAX_THROW);
		ball.vy = clamp(vy, -MAX_THROW_UP, MAX_THROW);
	};

	const createBall = (ledge: Ledge, x: number) => {
		const ball: Snowball = {
			id: nextId++,
			x,
			y: ledge.y,
			vx: 0,
			vy: 0,
			r: START_RADIUS,
			ledge,
			from: [],
			fuse: null,
			isPushed: false,
			el: null,
		};
		balls.push(ball);
		return ball;
	};

	/** The user can take the ball away from the gingerbread man */
	const isFree = (ball: Snowball) => balls.includes(ball) && ball !== led && ball !== held;

	const carry = (ball: Snowball) => {
		carried.add(ball);
		ball.ledge = null;
	};

	const isCarried = (ball: Snowball) => carried.has(ball);

	const launch = (ball: Snowball, vx: number, vy: number, fuse: number | null) => {
		carried.delete(ball);
		takeOff(ball);
		ball.vx = vx;
		ball.vy = vy;
		ball.fuse = fuse;
	};

	const roll = (ball: Snowball, ledge: Ledge, dt: number) => {
		const fromX = ball.x;

		if (ball !== led) {
			ball.vx *= Math.exp(-ROLL_FRICTION * dt);
			if (Math.abs(ball.vx) < 3) ball.vx = 0;
		}
		ball.x += ball.vx * dt;
		collect(ball, ledge, fromX);

		if (!isOver(ledge, ball.x)) {
			// A big ball rolls over the gap between two tiles instead of falling into it
			const reach = ball.r * 1.6;
			const next = ledges.find(
				l =>
					l !== ledge &&
					Math.abs(l.y - ledge.y) < 4 &&
					ball.x > l.x - reach &&
					ball.x < l.x + l.width + reach,
			);

			if (!next) {
				takeOff(ball);
				ball.vy = 0;
				return;
			}
			ball.ledge = next;
		}

		ball.y = surfaceAt(ball.ledge ?? ledge, ball.x) - ball.r;
	};

	const findLanding = (ball: Snowball, lastBottom: number) => {
		let target: Ledge | null = null;
		for (const ledge of ledges) {
			if (!isOver(ledge, ball.x)) continue;
			const surface = surfaceAt(ledge, ball.x);
			const isCrossed = lastBottom <= surface + 6 && ball.y + ball.r >= surface;
			if (isCrossed && (!target || ledge.y < target.y)) target = ledge;
		}
		return target;
	};

	const fly = (ball: Snowball, dt: number, cursor: Cursor | null, width: number, height: number) => {
		const lastBottom = ball.y + ball.r;

		ball.vy += GRAVITY * dt;
		ball.x += ball.vx * dt;
		ball.y += ball.vy * dt;

		if (ball.y - ball.r > height) return remove(ball);

		if (ball.fuse !== null) {
			if (cursor && Math.hypot(cursor.x - ball.x, cursor.y - ball.y) < ball.r + 12) return burst(ball);
			if (ball.fuse > 0) {
				ball.fuse -= dt;
				if (ball.fuse <= 0) takeOff(ball);
				return;
			}
		}

		// Ball comes back from the other side
		if (ball.x < -ball.r) ball.x = width + ball.r;
		else if (ball.x > width + ball.r) ball.x = -ball.r;

		const target = ball.vy > 0 ? findLanding(ball, lastBottom) : null;
		if (target) {
			// A fast ball ends up deep inside the panel in one frame
			ball.y = surfaceAt(target, ball.x) - ball.r;
			if (ball.vy > SMASH_SPEED) return smash(ball, target);
			ball.ledge = target;
			ball.vy = 0;
			return;
		}

		ball.from = ball.from.filter(l => isTouching(ball, l));
		const obstacle = ledges.find(l => !ball.from.includes(l) && isTouching(ball, l));
		if (obstacle) smash(ball, obstacle);
	};

	const release = (cursor: Cursor | null) => {
		if (!led) return;
		const ball = led;
		led = null;

		if (!ball.ledge) return;
		if (ball.r < MIN_RADIUS) return crumble(ball, ball.ledge);
		// A fast sweep along the panel is never perfectly level, it should only roll the ball
		if (!cursor || cursor.vy > -THROW_SPEED || -cursor.vy < Math.abs(cursor.vx) * 0.5) return;

		takeOff(ball);
		ball.vx = clamp(cursor.vx * 0.7, -MAX_SPEED, MAX_SPEED);
		ball.vy = clamp(cursor.vy * 0.5, -MAX_SPEED / 2, 0);
	};

	const canLead = (ball: Snowball, { x, y }: Cursor) =>
		ball.ledge &&
		Math.abs(x - ball.x) < ball.r + 80 &&
		y > ball.y - ball.r - 14 &&
		y < Math.max(ball.y + ball.r, ball.ledge.y) + 14;

	const follow = (cursor: Cursor | null, dt: number) => {
		if (led && (!cursor || !canLead(led, cursor))) release(cursor);
		if (!cursor) return void (sweep = 0);

		if (!led) {
			// Mostly vertical moves are just the cursor passing by on its way to a button
			const isSweeping = Math.abs(cursor.vx) > 40 && Math.abs(cursor.vx) > Math.abs(cursor.vy) * 2;
			if (!isSweeping) return;

			led = balls.find(b => b.ledge && Math.hypot(cursor.x - b.x, cursor.y - b.y) < b.r + 10) ?? null;
		}

		if (!led) {
			const ledge = ledges.find(
				l => isOver(l, cursor.x) && cursor.y > l.y - depthAt(l, cursor.x) - 6 && cursor.y < l.y + 8,
			);
			if (!ledge) return void (sweep = 0);

			sweep += Math.abs(cursor.vx) * dt;
			if (sweep < SWEEP_DISTANCE || depthAt(ledge, cursor.x) < MIN_DEPTH + 1) return;
			sweep = 0;

			if (balls.length >= MAX_BALLS) {
				const oldest = balls.find(b => b.ledge);
				if (oldest?.ledge) crumble(oldest, oldest.ledge);
			}

			led = createBall(ledge, cursor.x);
		}

		led.vx = clamp((cursor.x - led.x) * 14, -MAX_SPEED, MAX_SPEED);
	};

	const mergeTouching = () => {
		for (const ball of [...balls])
			for (const other of [...balls]) {
				if (ball === other || !ball.ledge || ball.ledge !== other.ledge) continue;
				if (!balls.includes(ball) || !balls.includes(other)) continue;
				if (other === led || other.isPushed || (ball !== led && !ball.isPushed && ball.r < other.r)) continue;
				if (Math.abs(ball.x - other.x) > (ball.r + other.r) * 0.8) continue;

				addSnow(ball, Math.PI * other.r ** 2);
				remove(other);
			}
	};

	const settle = (ledge: Ledge, dt: number) => {
		const levelShare = 1 - Math.exp(-dt / SETTLE_TIME);
		const growShare = isHeavy ? 1 - Math.exp(-dt / HEAVY_SETTLE_TIME) : levelShare;
		for (let i = 0; i < ledge.depths.length; i++) {
			const missing = restDepth(ledge, i) - ledge.depths[i];
			if (Math.abs(missing) < 0.05) continue;
			ledge.depths[i] += missing * (missing > 0 ? growShare : levelShare);
			ledge.isDirty = true;
		}
	};

	const step = (dt: number, cursor: Cursor | null, width: number, height: number) => {
		follow(held ? null : cursor, dt);

		for (const ball of [...balls])
			if (ball === held) {
				if (!cursor) continue;
				grip ??= { x: ball.x - cursor.x, y: ball.y - cursor.y };
				ball.x = cursor.x + grip.x;
				ball.y = cursor.y + grip.y;
			} else if (carried.has(ball)) continue;
			else if (ball.ledge) roll(ball, ball.ledge, dt);
			else fly(ball, dt, cursor, width, height);

		mergeTouching();
		for (const ledge of ledges) settle(ledge, dt);

		for (let i = puffs.length - 1; i >= 0; i--) {
			const puff = puffs[i];
			puff.life -= dt * 1.6;
			puff.vy += GRAVITY * 0.5 * dt;
			puff.x += puff.vx * dt;
			puff.y += puff.vy * dt;
			if (puff.life <= 0) puffs.splice(i, 1);
		}
	};

	const drawLedge = (ctx: CanvasRenderingContext2D, ledge: Ledge, color: string) => {
		const { depths, width, seed } = ledge;
		const last = depths.length - 1;
		const gap = width / last;

		ctx.clearRect(0, 0, width, SNOW_ABOVE + SNOW_BELOW);
		ctx.fillStyle = `rgb(${color})`;
		ctx.beginPath();
		ctx.moveTo(0, SNOW_ABOVE - depths[0]);
		for (let i = 0; i < last; i++)
			ctx.quadraticCurveTo(
				i * gap,
				SNOW_ABOVE - depths[i],
				(i + 0.5) * gap,
				SNOW_ABOVE - (depths[i] + depths[i + 1]) / 2,
			);
		ctx.lineTo(width, SNOW_ABOVE - depths[last]);
		for (let i = last; i >= 0; i--)
			ctx.lineTo(i * gap, SNOW_ABOVE + Math.min(depths[i], 2) * (1 + Math.sin(i * 0.7 + seed) / 2));
		ctx.fill();
	};

	const drawPuffs = (ctx: CanvasRenderingContext2D, color: string, offsetX: number, offsetY: number) => {
		ctx.fillStyle = `rgb(${color})`;
		for (const puff of puffs) {
			ctx.globalAlpha = Math.min(1, puff.life * 2);
			ctx.beginPath();
			ctx.arc(puff.x + offsetX, puff.y + offsetY, puff.r, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	};

	/** A ball that only starts to grow isn't a threat yet */
	const isArmed = () => !!held || (!!led && led.r >= MIN_RADIUS + 2);

	const hasPuffs = () => puffs.length > 0;

	return {
		ledges,
		balls,
		isOver,
		surfaceAt,
		setHeavy,
		setPanels,
		place,
		grab,
		drop,
		createBall,
		crumble,
		burst,
		remove,
		explode,
		pile,
		isFree,
		carry,
		isCarried,
		launch,
		step,
		drawLedge,
		drawPuffs,
		hasPuffs,
		isArmed,
	};
};

interface Flake {
	x: number;
	y: number;
	/** 0 - far, small and slow, 1 - close */
	depth: number;
	phase: number;
}

const HEAVY_SNOW = 4;

export const createSnowfall = () => {
	let width = 0;
	let height = 0;
	let time = 0;
	let isHeavy = false;
	let flakes: Flake[] = [];

	const createFlake = (): Flake => ({
		x: Math.random() * width,
		y: Math.random() * height,
		depth: Math.random(),
		phase: Math.random() * Math.PI * 2,
	});

	const flakeCount = () => Math.min(90, Math.round((width * height) / 24_000)) * (isHeavy ? HEAVY_SNOW : 1);

	const resize = (newWidth: number, newHeight: number) => {
		width = newWidth;
		height = newHeight;
		flakes = Array.from({ length: flakeCount() }, createFlake);
	};

	const setHeavy = (value: boolean) => {
		isHeavy = value;
		flakes = Array.from({ length: flakeCount() }, (_, i) => flakes[i] ?? createFlake());
	};

	const draw = (ctx: CanvasRenderingContext2D, color: string, dt: number) => {
		time += dt;
		ctx.fillStyle = `rgb(${color})`;

		for (const flake of flakes) {
			flake.y += (18 + flake.depth * 30) * dt;
			flake.x += (Math.sin(time * 0.6 + flake.phase) * 12 + 4) * dt;

			if (flake.y > height + 4) {
				flake.y = -4;
				flake.x = Math.random() * width;
			}
			if (flake.x > width + 4) flake.x = -4;

			ctx.globalAlpha = 0.35 + flake.depth * 0.5;
			ctx.beginPath();
			ctx.arc(flake.x, flake.y, 0.7 + flake.depth, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	};

	return { resize, setHeavy, draw };
};
