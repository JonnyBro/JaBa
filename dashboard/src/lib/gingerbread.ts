import {
	GRAVITY,
	MAX_BALLS,
	MIN_RADIUS,
	type createSnowfield,
	type Cursor,
	type Ledge,
	type Snowball,
} from "@/lib/snow";
import { unlock } from "@/lib/gingerbread-events";
import { SNOWMAN_PARTS, type createSnowmen, type Snowman } from "@/lib/snowman";

export const MAN_WIDTH = 36;
export const MAN_HEIGHT = 43;

const WALK_SPEED = 38;
const RUN_SPEED = 240;
/** He gets tired after running for a while, otherwise he'd be too hard to catch */
const TIRED_SPEED = 120;
const MAX_STAMINA = 3;
/** Only a snowball or a cursor that rushes at him scares him */
const SCARE_DISTANCE = 130;
const SCARE_SPEED = 1100;
const ROLL_SPEED = 48;
const AIM_TIME = 0.7;
const THROW_DISTANCE = 700;
/** Seconds between the snowballs he makes */
const SNOWBALL_PAUSE = 12;
/** The same while the friend is here and they throw at each other */
const FIGHT_PAUSE = 3;
const SNOWMAN_PAUSE = 240;
const SNOWMAN_MIN_PANEL = 420;
const PART_SIZES = [12, 9, 7];
/** A rolling ball of this radius picks him up */
const STICKY_RADIUS = 22;
/** Seconds in a ball that lies still before he gets out himself */
const STUCK_TIME = 7;
/** Smaller balls only make him stagger */
const LIGHT_RADIUS = 9;
const HAT_SPEED = 900;
const FLING_SPEED = 3500;
/** Distance on the cursor for the hidden achievement */
const RIDE_DISTANCE = 4000;
/** Seconds before he gets a new hat, when he can't reach the lost one */
const HAT_TIME = 15;
const BITE_CLICK = 0.4;
const REGROW_TIME = 60;
/** Seconds without the user doing anything */
const SIT_AFTER = 60;
const SLEEP_AFTER = 8;
const PHRASE_TIME = 2.4;
const MAX_THROW = 1800;
const MAX_THROW_UP = 1100;
/** A thrown man bounces when he lands faster than this */
const BOUNCE_SPEED = 380;
const DAZED_TIME = 1.6;
/** Seconds off the screen before he comes back to where the user is */
const LOST_TIME = 4;
const EDGE = 8;
/** Where he holds the cursor, below the arrow so it stays visible */
const GRIP_X = 4;
const GRIP_Y = 14;
/** How far above the head the raised hands are */
const ARM_REACH = 10;
/** A cursor faster than this is too fast to jump at or off */
const CALM_SPEED = 150;
const SHAKE_SPEED = 1400;
const SHAKE_TIME = 0.3;
const JUMP_OFF = 350;
/** Seconds between the jumps at the cursor */
const HANG_PAUSE = 15;

type Mode =
	| "away"
	| "idle"
	| "walk"
	| "run"
	| "roll"
	| "aim"
	| "jump"
	| "hang"
	| "thrown"
	| "dazed"
	| "held"
	| "stuck"
	| "sit"
	| "dance"
	| "cheer"
	| "sad"
	| "stagger";
export type Limb = "left-arm" | "right-arm" | "left-leg" | "right-leg";

/** Number of variants, the strings are gingerbread.<name><number> */
const PHRASES = {
	caught: 3,
	hit: 2,
	ouch: 2,
	bitten: 2,
	woke: 1,
	hat: 1,
	joy: 2,
	sad: 2,
	stuck: 1,
	built: 1,
	broken: 1,
	hello: 1,
	bye: 1,
	newYear: 1,
};
type Phrase = keyof typeof PHRASES;

const LIMBS: Limb[] = ["left-arm", "right-arm", "left-leg", "right-leg"];

export interface Gingerbread {
	/** The middle */
	x: number;
	/** The feet */
	y: number;
	vx: number;
	vy: number;
	angle: number;
	facing: number;
	/** Grows with the distance walked, the legs swing by it */
	stride: number;
	mode: Mode;
	isWaving: boolean;
	isAsleep: boolean;
	missing: { limb: Limb; seconds: number }[];
	/** Key of what he says now */
	phrase: string | null;
}

export interface Hat {
	x: number;
	y: number;
	vx: number;
	vy: number;
	angle: number;
	isWorn: boolean;
	ledge: Ledge | null;
	lostFor: number;
}

export interface Surroundings {
	/** Seconds since the user did something */
	idleFor: number;
	hasMusic: boolean;
}

interface Options {
	/** Only comes to visit: no hat, doesn't hang on the cursor and doesn't build */
	isFriend?: boolean;
	getRival: () => Gingerbread;
	builder: ReturnType<typeof createSnowmen>;
}

export interface View {
	top: number;
	bottom: number;
	width: number;
	height: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));
const random = (min: number, max: number) => min + Math.random() * (max - min);

export const createGingerbread = (
	field: ReturnType<typeof createSnowfield>,
	{ isFriend = false, getRival, builder }: Options,
) => {
	const { ledges, balls, isOver, surfaceAt } = field;

	const man: Gingerbread = {
		x: 0,
		y: -200,
		vx: 0,
		vy: 0,
		angle: 0,
		facing: 1,
		stride: 0,
		mode: "away",
		isWaving: false,
		isAsleep: false,
		missing: [],
		phrase: null,
	};
	const hat: Hat = { x: 0, y: -200, vx: 0, vy: 0, angle: 0, isWorn: true, ledge: null, lostFor: 0 };

	let ledge: Ledge | null = null;
	let grip: { x: number; y: number } | null = null;
	/** Seconds left in the current mode */
	let timer = isFriend ? random(60, 150) : 1;
	let phraseFor = 0;
	let sinceGrab = 10;
	let satFor = 0;
	/** Where he goes on purpose */
	let errand: { x: number; isRunning: boolean; done: () => void } | null = null;
	let isBuilding = false;
	/** The snowman he works on or has built */
	let project: Snowman | null = null;
	let buildPause = 40;
	let isAngry = false;
	let isAimingAtRival = false;
	let thrown: Snowball | null = null;
	let stuckIn: Snowball | null = null;
	let stuckSpeed = 0;
	let stillFor = 0;
	let unstickPause = 0;
	/** Seconds until the friend goes home */
	let stay = 0;
	let isLeaving = false;
	let isVisiting = false;
	let stamina = MAX_STAMINA;
	let isTired = false;
	let lostFor = 0;
	let ball: Snowball | null = null;
	let snowballPause = 5;
	let hangPause = 5;
	let isCatching = false;
	/** The panel he jumped at the cursor from */
	let origin: Ledge | null = null;
	let spin = 0;
	let calmFor = 0;
	let rideLength = 0;
	let shakenFor = 0;

	const letGo = () => {
		if (ball) ball.isPushed = false;
		if (ball && man.mode === "aim" && field.isFree(ball)) field.launch(ball, 0, 0, null);
		ball = null;
		errand = null;
		isBuilding = false;
		stuckIn = null;
		man.isAsleep = false;
	};

	const say = (name: Phrase) => {
		man.phrase = `${name}${Math.ceil(Math.random() * PHRASES[name])}`;
		phraseFor = PHRASE_TIME;
	};

	const isRivalHere = () => getRival().mode !== "away";

	const loseHat = (vx: number, vy: number) => {
		if (isFriend || !hat.isWorn) return;
		Object.assign(hat, {
			x: man.x,
			y: man.y - MAN_HEIGHT,
			vx: vx * 0.4,
			vy: Math.min(vy * 0.2, 0) - 220,
			angle: 0,
			isWorn: false,
			ledge: null,
			lostFor: 0,
		});
	};

	const findLanding = (x: number, lastY: number, y: number) => {
		let target: Ledge | null = null;
		for (const l of ledges) {
			if (!l.width || !isOver(l, x)) continue;
			const surface = surfaceAt(l, x);
			if (lastY <= surface + 6 && y >= surface && (!target || l.y < target.y)) target = l;
		}
		return target;
	};

	const stepHat = (dt: number, view: View) => {
		if (hat.isWorn) return;
		hat.lostFor += dt;
		if (hat.lostFor > HAT_TIME || hat.y > view.height) return void (hat.isWorn = true);

		if (hat.ledge && ledges.includes(hat.ledge) && isOver(hat.ledge, hat.x))
			return void (hat.y = surfaceAt(hat.ledge, hat.x));

		const lastY = hat.y;
		hat.ledge = null;
		hat.vx *= Math.exp(-1.2 * dt);
		hat.vy = Math.min(hat.vy + 500 * dt, 220);
		hat.x = clamp(hat.x + hat.vx * dt, 10, view.width - 10);
		hat.y += hat.vy * dt;
		hat.angle += hat.vx * dt;

		hat.ledge = hat.vy > 0 ? findLanding(hat.x, lastY, hat.y) : null;
		if (hat.ledge) hat.angle = 0;
	};

	const leave = (delay: number) => {
		letGo();
		man.phrase = null;
		man.mode = "away";
		man.y = -200;
		ledge = null;
		timer = delay;
	};

	const spawn = (view: View) => {
		const visible = ledges.filter(l => l.width && !l.hasRoof && l.y > view.top + 100 && l.y < view.bottom);
		if (!visible.length) return void (timer = 1);

		const target = visible[Math.floor(Math.random() * visible.length)];
		man.x = random(target.x + 20, target.x + target.width - 20);
		man.y = view.top;
		man.vx = 0;
		man.vy = 0;
		man.angle = 0;
		man.mode = "jump";
		lostFor = 0;
		if (!isFriend || isVisiting) return;
		isVisiting = true;
		stay = random(45, 75);
		say("hello");
	};

	const rest = () => {
		man.mode = "idle";
		man.vx = 0;
		man.isWaving = Math.random() < 0.4;
		timer = random(1, 3);
	};

	const walk = () => {
		man.mode = "walk";
		man.facing = Math.random() < 0.5 ? -1 : 1;
		timer = random(2, 7);
	};

	const jump = (vx: number, vy: number) => {
		letGo();
		man.mode = "jump";
		isCatching = false;
		man.vx = vx;
		man.vy = vy;
		if (vx) man.facing = Math.sign(vx);
		ledge = null;
	};

	const throwMan = (vx: number, vy: number) => {
		letGo();
		man.mode = "thrown";
		man.vx = vx;
		man.vy = vy;
		ledge = null;
	};

	const bite = () => {
		const left = LIMBS.filter(limb => !man.missing.some(m => m.limb === limb));
		// He always keeps at least two
		if (left.length < 3) return;
		man.missing.push({ limb: left[Math.floor(Math.random() * left.length)], seconds: REGROW_TIME });
		say("bitten");
		if (left.length === 3) unlock("bitten");
	};

	const grab = () => {
		letGo();
		if (sinceGrab < BITE_CLICK) bite();
		else say("caught");
		if (isFriend) unlock("friend");
		sinceGrab = 0;
		isLeaving = false;
		man.mode = "held";
		man.vx = 0;
		man.vy = 0;
		ledge = null;
		grip = null;
	};

	const drop = (vx: number, vy: number) => {
		if (man.mode !== "held") return;

		// Put down a bit below the edge, he would fall through the panel
		const near = ledges.find(l => isOver(l, man.x) && man.y > l.y && man.y - l.y < MAN_HEIGHT);
		if (near) man.y = surfaceAt(near, man.x) - 1;

		if (Math.hypot(vx, vy) > HAT_SPEED) loseHat(vx, vy);
		if (Math.hypot(vx, vy) > FLING_SPEED) unlock("fling");
		throwMan(clamp(vx, -MAX_THROW, MAX_THROW), clamp(vy, -MAX_THROW_UP, MAX_THROW));
	};

	const isScaredBy = (cursor: Cursor | null) => {
		if (!cursor) return false;
		const [dx, dy] = [man.x - cursor.x, man.y - MAN_HEIGHT / 2 - cursor.y];
		if (Math.hypot(dx, dy) > SCARE_DISTANCE) return false;
		if (cursor.hasSnowball) return true;
		return Math.hypot(cursor.vx, cursor.vy) > SCARE_SPEED && dx * cursor.vx + dy * cursor.vy > 0;
	};

	const onEdge = (current: Ledge) => {
		const { facing } = man;

		for (const other of ledges) {
			const gap = facing > 0 ? other.x - current.x - current.width : current.x - other.x - other.width;
			if (other === current || !other.width || Math.abs(other.y - current.y) > 30 || gap < -4 || gap > 60)
				continue;
			return jump((facing * (gap + 45)) / 0.4, -320);
		}

		const isRunning = man.mode === "run";
		const landing = man.x + facing * 60;
		const canJumpDown = ledges.some(l => l.y > current.y + 10 && l.y < current.y + 600 && isOver(l, landing));
		if (canJumpDown && (isRunning || Math.random() < 0.35)) return jump(facing * 130, -280);

		// Nowhere to run, so he leaps over the cursor
		if (isRunning) return jump(-facing * 340, -560);
		man.facing = -facing;
	};

	const startRolling = (current: Ledge, facing = man.x < current.x + current.width / 2 ? 1 : -1) => {
		man.mode = "roll";
		man.facing = facing;
		man.isWaving = false;
		timer = random(3.5, 6);
		snowballPause = isRivalHere() ? FIGHT_PAUSE : SNOWBALL_PAUSE;
		isAngry = false;
		ball = field.createBall(current, man.x + man.facing * 14);
		ball.isPushed = true;
	};

	const canRoll = (current: Ledge) =>
		snowballPause <= 0 && !current.hasRoof && current.width > 160 && balls.length < MAX_BALLS - 2;

	const getTarget = (cursor: Cursor | null) => {
		if (!isAimingAtRival) return cursor;
		const { x, y, mode } = getRival();
		return mode === "away" ? null : { x, y: y - MAN_HEIGHT / 2 };
	};

	/** The user can break it or add a part, and then it's another object with the same id */
	const getProject = () => builder.snowmen.find(({ id }) => id === project?.id);

	const getBase = (current: Ledge) => {
		const last = getProject();
		return last?.ledge === current && last.radii.length < SNOWMAN_PARTS ? last : null;
	};

	const canBuild = (current: Ledge) => {
		if (isFriend || current.hasRoof || current.width < SNOWMAN_MIN_PANEL || balls.length > MAX_BALLS - 3)
			return false;
		const last = getProject();
		if (last && last.radii.length >= SNOWMAN_PARTS) return false;
		// An unfinished one on another panel is abandoned
		return last?.ledge === current || (buildPause <= 0 && !isRivalHere());
	};

	const build = (current: Ledge) => {
		const base = getBase(current);
		const roll = (facing?: number) => {
			startRolling(current, facing);
			isBuilding = true;
			timer = base ? 8 : 3;
		};
		if (!base) return roll();

		// He walks away first, a ball needs some way to grow
		const side = base.x > current.x + current.width / 2 ? -1 : 1;
		errand = { x: base.x + side * 150, isRunning: false, done: () => roll(-side) };
	};

	const addPart = (current: Ledge, isAtSnowman: boolean) => {
		const part = ball!;
		letGo();
		rest();
		const base = getBase(current);
		if (!base) {
			project = builder.place(current, part.x, [PART_SIZES[0]]);
			buildPause = 90;
		} else if (isAtSnowman) project = builder.grow(base, PART_SIZES[base.radii.length]);
		else return field.crumble(part, current);

		field.remove(part);
		if (project.radii.length < SNOWMAN_PARTS) return;
		buildPause = SNOWMAN_PAUSE;
		pose("cheer");
		say("built");
	};

	const roll = (current: Ledge, dt: number, cursor: Cursor | null) => {
		if (!ball || !field.isFree(ball) || ball.ledge !== current) {
			letGo();
			return rest();
		}

		man.x += man.facing * ROLL_SPEED * dt;
		man.stride += (ROLL_SPEED * dt) / 7;
		man.angle = man.facing * 10;
		ball.vx = (man.x + man.facing * (ball.r + 13) - ball.x) * 14;

		const front = ball.x + man.facing * (ball.r + EDGE);
		const base = isBuilding ? getBase(current) : null;
		const isAtSnowman = !!base && (base.x - front) * man.facing < 0;
		if (timer > 0 && isOver(current, front) && !isAtSnowman) return;

		man.angle = 0;
		if (isBuilding) return addPart(current, isAtSnowman);

		isAimingAtRival = isRivalHere() && Math.random() < 0.8;
		const target = getTarget(cursor);
		if (ball.r < MIN_RADIUS) field.crumble(ball, current);
		else if (target && Math.hypot(target.x - man.x, target.y - man.y) < THROW_DISTANCE) {
			man.mode = "aim";
			timer = AIM_TIME;
			field.carry(ball);
			return;
		}
		letGo();
		rest();
	};

	const aim = (cursor: Cursor | null) => {
		if (!ball || !field.isFree(ball)) {
			ball = null;
			return rest();
		}

		const target = getTarget(cursor);
		if (target) man.facing = Math.sign(target.x - man.x) || man.facing;
		ball.x = man.x;
		ball.y = man.y - MAN_HEIGHT - ball.r - 2;
		if (timer > 0) return;

		if (target) {
			const [dx, dy] = [target.x - ball.x, target.y - ball.y];
			const time = clamp(Math.hypot(dx, dy) / 650, 0.35, 0.9);
			field.launch(ball, dx / time, dy / time - (GRAVITY * time) / 2, time);
			if (!isAimingAtRival) thrown = ball;
		} else letGo();
		ball = null;
		rest();
		man.isWaving = true;
	};

	const speedOf = ({ vx, vy }: Cursor) => Math.hypot(vx, vy);

	const canCatch = (cursor: Cursor) => {
		const rise = man.y - MAN_HEIGHT - cursor.y - GRIP_Y;
		return (
			!isFriend &&
			!cursor.hasSnowball &&
			hangPause <= 0 &&
			speedOf(cursor) < CALM_SPEED &&
			Math.abs(cursor.x - man.x) < 120 &&
			rise > 0 &&
			rise < 150
		);
	};

	const catchCursor = (current: Ledge, cursor: Cursor) => {
		const vy = -Math.sqrt(2 * GRAVITY * (man.y - MAN_HEIGHT - cursor.y - GRIP_Y + 8));
		jump((cursor.x + GRIP_X - man.x) / (-vy / GRAVITY), vy);
		isCatching = true;
		origin = current;
		hangPause = HANG_PAUSE;
	};

	const isAtCursor = (cursor: Cursor) =>
		Math.hypot(cursor.x + GRIP_X - man.x, cursor.y + GRIP_Y - (man.y - MAN_HEIGHT)) < 24;

	const startHanging = () => {
		man.mode = "hang";
		isCatching = false;
		spin = clamp(-man.vx, -200, 200);
		rideLength = 0;
		man.vx = 0;
		man.vy = 0;
		calmFor = 0;
		shakenFor = 0;
		timer = random(7, 12);
	};

	/** Without a panel nearby he keeps hanging, returns false then */
	const jumpOff = (canReturn: boolean) => {
		// He would land on the old panel on the way to the ones below it
		const isBlocked = (l: Ledge) =>
			!canReturn && !!origin && isOver(origin, man.x) && origin.y > man.y - 6 && l.y >= origin.y;

		const targets = ledges
			.filter(l => l.width > 60 && (canReturn || l !== origin) && !isBlocked(l))
			.map(l => ({ dx: clamp(man.x, l.x + 25, l.x + l.width - 25) - man.x, dy: l.y - man.y }))
			.filter(({ dx, dy }) => Math.abs(dx) < 220 && dy > -30 && dy < 400)
			.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
		if (!targets.length) return false;

		const [{ dx, dy }] = targets;
		jump((dx * GRAVITY) / (JUMP_OFF + Math.sqrt(JUMP_OFF ** 2 + 2 * GRAVITY * dy)), -JUMP_OFF);
		man.angle = 0;
		hangPause = HANG_PAUSE;
		return true;
	};

	const hang = (dt: number, cursor: Cursor | null) => {
		if (!cursor || cursor.hasSnowball) {
			man.angle = 0;
			return jump(0, 0);
		}

		const speed = speedOf(cursor);
		shakenFor = speed > SHAKE_SPEED ? shakenFor + dt : Math.max(0, shakenFor - dt);
		if (shakenFor > SHAKE_TIME) {
			hangPause = HANG_PAUSE;
			return throwMan(clamp(cursor.vx * 0.4, -900, 900), clamp(cursor.vy * 0.4, -700, 700));
		}

		rideLength += speed * dt;
		if (rideLength > RIDE_DISTANCE) unlock("ride");

		calmFor = speed < CALM_SPEED ? calmFor + dt : 0;
		if (calmFor > 1.5 && jumpOff(timer <= 0)) return;

		spin += ((clamp(cursor.vx * 0.07, -70, 70) - man.angle) * 70 - spin * 4) * dt;
		man.angle += spin * dt;
		man.stride += dt * 5;

		// He swings around the hands, but the picture turns around its middle
		const radians = (man.angle * Math.PI) / 180;
		const reach = MAN_HEIGHT / 2 + ARM_REACH;
		man.x = cursor.x + GRIP_X - Math.sin(radians) * reach;
		man.y = cursor.y + GRIP_Y + Math.cos(radians) * reach + MAN_HEIGHT / 2;
	};

	const pose = (mode: "dance" | "cheer" | "sad") => {
		letGo();
		man.mode = mode;
		man.vx = 0;
		man.angle = 0;
		timer = mode === "dance" ? random(6, 11) : 1.8;
	};

	const holdPose = (dt: number, hasMusic: boolean) => {
		if (man.mode === "stagger") {
			man.vx *= Math.exp(-5 * dt);
			man.x += man.vx * dt;
			man.angle = Math.sin(timer * 22) * 24 * Math.max(timer, 0);
		}
		man.stride += dt * 9;
		if (man.mode === "dance") man.facing = Math.floor(man.stride / 6) % 2 ? 1 : -1;
		if (timer > 0 && (man.mode !== "dance" || hasMusic)) return;
		man.angle = 0;
		rest();
	};

	const isCalm = () => !!ledge && ["idle", "walk", "roll", "sit", "dance"].includes(man.mode);

	const react = (reaction: "joy" | "sad") => {
		if (!isCalm()) return;
		pose(reaction === "joy" ? "cheer" : "sad");
		say(reaction);
	};

	const celebrate = () => {
		if (isCalm()) pose("cheer");
		say("newYear");
	};

	const onSnowmanBroken = () => {
		buildPause = SNOWMAN_PAUSE / 2;
		if (man.mode === "away") return;
		if (isCalm()) pose("sad");
		say("broken");
		isAngry = true;
		snowballPause = 0;
	};

	const sit = (dt: number, cursor: Cursor | null, idleFor: number) => {
		satFor += dt;
		man.stride += dt * 3;
		const isWoken = idleFor < 1;
		if (!isWoken) return void (man.isAsleep = satFor > SLEEP_AFTER);

		const isNear = !!cursor && Math.hypot(cursor.x - man.x, cursor.y - man.y) < 300;
		if (!man.isAsleep || !isNear) {
			man.isAsleep = false;
			return rest();
		}
		say("woke");
		unlock("woke");
		jump(0, -320);
	};

	const stickTo = (target: Snowball) => {
		letGo();
		man.mode = "stuck";
		man.angle = (Math.sign(target.vx) || 1) * 70;
		ledge = null;
		stuckIn = target;
		stillFor = 0;
		say("stuck");
		unlock("rolled");
	};

	const checkRollers = () => {
		if (unstickPause > 0) return;
		const roller = balls.find(
			b =>
				b !== ball &&
				b.ledge &&
				b.ledge === ledge &&
				b.r >= STICKY_RADIUS &&
				Math.abs(b.vx) > 60 &&
				Math.abs(b.x - man.x) < b.r,
		);
		if (!roller) return;

		stickTo(roller);
	};

	const turnInBall = (dt: number) => {
		if (!stuckIn || !balls.includes(stuckIn)) {
			unstickPause = 2;
			loseHat(stuckSpeed, 0);
			return throwMan(stuckSpeed * 0.4, -260);
		}

		const { x, y, r, vx } = stuckIn;
		stuckSpeed = vx;
		stillFor = stuckIn.ledge && Math.abs(vx) < 20 && field.isFree(stuckIn) ? stillFor + dt : 0;
		if (stillFor > STUCK_TIME) {
			unstickPause = 2;
			man.angle = 0;
			return jump(0, -380);
		}

		man.angle += ((vx * dt) / r) * (180 / Math.PI);
		man.stride += dt * 14;
		const radians = (man.angle * Math.PI) / 180;
		man.x = x + Math.sin(radians) * r * 0.6;
		man.y = y - Math.cos(radians) * r * 0.6 + MAN_HEIGHT / 2;
	};

	const decide = (current: Ledge, { idleFor, hasMusic }: Surroundings, view: View) => {
		if (isFriend && stay <= 0) {
			isLeaving = true;
			say("bye");
			return jump(0, -Math.sqrt(2 * GRAVITY * Math.max(200, man.y - view.top + 80)));
		}
		if (!hat.isWorn && hat.ledge === current) {
			errand = {
				x: hat.x,
				isRunning: true,
				done: () => {
					hat.isWorn = true;
					say("hat");
					rest();
				},
			};
			return;
		}
		if (idleFor > SIT_AFTER && !isRivalHere()) {
			man.mode = "sit";
			satFor = 0;
			return;
		}
		if (isAngry && canRoll(current)) return startRolling(current);
		if (hasMusic && Math.random() < 0.7) return pose("dance");
		if (canBuild(current) && Math.random() < (getBase(current) ? 0.9 : 0.5)) return build(current);
		if (canRoll(current) && Math.random() < (isRivalHere() ? 0.85 : 0.5)) return startRolling(current);
		walk();
	};

	const move = (current: Ledge, dt: number, cursor: Cursor | null, around: Surroundings, view: View) => {
		if (isScaredBy(cursor) && cursor) {
			letGo();
			man.mode = "run";
			timer = 0.6;
			// Without the gap he'd turn back and forth right under the cursor
			if (Math.abs(man.x - cursor.x) > EDGE) man.facing = Math.sign(man.x - cursor.x);
		} else if (errand) {
			const { x, isRunning, done } = errand;
			const target = clamp(x, current.x + EDGE * 2, current.x + current.width - EDGE * 2);
			if (Math.abs(target - man.x) < EDGE) {
				errand = null;
				man.angle = 0;
				return done();
			}
			man.facing = Math.sign(target - man.x);
			man.mode = isRunning ? "run" : "walk";
			timer = 1;
		} else if (cursor && canCatch(cursor) && Math.random() < dt * 1.2) return catchCursor(current, cursor);
		else if (timer <= 0)
			if (man.mode === "walk" || man.mode === "run") rest();
			else return decide(current, around, view);

		if (man.mode === "run") {
			stamina = Math.max(0, stamina - dt);
			if (!stamina) isTired = true;
		} else {
			stamina = Math.min(MAX_STAMINA, stamina + dt);
			if (stamina > MAX_STAMINA / 2) isTired = false;
		}

		const isLimping = man.missing.some(({ limb }) => limb.endsWith("leg"));
		const fullSpeed =
			man.mode === "run" ? (isTired ? TIRED_SPEED : RUN_SPEED) : man.mode === "walk" ? WALK_SPEED : 0;
		const speed = isLimping ? fullSpeed * 0.6 : fullSpeed;
		man.vx = man.facing * speed;
		man.x += man.vx * dt;
		man.stride += (speed * dt) / (man.mode === "run" ? 14 : 7);
		man.angle = (man.mode === "run" ? man.facing * 8 : 0) + (isLimping && speed ? Math.sin(man.stride) * 9 : 0);

		const isPastEdge = man.facing > 0 ? man.x > current.x + current.width - EDGE : man.x < current.x + EDGE;
		if (speed && isPastEdge) onEdge(current);
	};

	const lie = (current: Ledge, dt: number) => {
		man.vx *= Math.exp(-5 * dt);
		man.x += man.vx * dt;
		if (!isOver(current, man.x)) return throwMan(man.vx, 0);
		if (timer <= 0) rest();
	};

	const land = (target: Ledge) => {
		man.y = surfaceAt(target, man.x);

		if (man.mode === "thrown" && man.vy > BOUNCE_SPEED) {
			man.vy *= -0.4;
			man.vx *= 0.6;
			return;
		}

		ledge = target;
		if (man.mode === "thrown") {
			man.mode = "dazed";
			man.angle = (Math.sign(man.vx) || man.facing) * 90;
			timer = DAZED_TIME;
		} else rest();
		man.vy = 0;
	};

	const fly = (dt: number, cursor: Cursor | null, view: View) => {
		const lastY = man.y;
		man.vy += GRAVITY * dt;
		man.x += man.vx * dt;
		man.y += man.vy * dt;
		if (man.mode === "thrown") man.angle += clamp(man.vx * 1.2, -900, 900) * dt;

		if (isCatching && cursor && isAtCursor(cursor)) return startHanging();

		const half = MAN_WIDTH / 2;
		if (man.x < half || man.x > view.width - half) {
			man.x = clamp(man.x, half, view.width - half);
			man.vx *= -0.6;
		}

		if (isLeaving && man.y < view.top) {
			isLeaving = false;
			isVisiting = false;
			return leave(random(180, 300));
		}

		if (man.y - MAN_HEIGHT > view.height) return leave(random(1.5, 3));
		if (man.vy <= 0) return;

		const target = findLanding(man.x, lastY, man.y);
		if (target) land(target);
	};

	const checkSnowballs = (dt: number) => {
		const hit = balls.find(b => {
			if (b.ledge || b === ball || (b.fuse && b.fuse > 0) || Math.hypot(b.vx, b.vy) < 200) return false;
			// A fast ball can jump over him in one frame, so its whole way is checked
			const [dx, dy] = [b.x - man.x, b.y - (man.y - MAN_HEIGHT / 2)];
			const [px, py] = [b.vx * dt, b.vy * dt];
			const back = clamp((dx * px + dy * py) / (px * px + py * py || 1), 0, 1);
			return Math.hypot(dx - px * back, dy - py * back) < b.r + MAN_WIDTH / 2;
		});
		if (!hit || !field.isFree(hit)) return;

		if (hit.r >= STICKY_RADIUS) {
			if (unstickPause <= 0) stickTo(hit);
			return;
		}

		const { r, vx, vy, fuse } = hit;
		field.burst(hit);
		if (man.mode === "thrown" || man.mode === "dazed") return;

		say("ouch");
		if (r < LIGHT_RADIUS && ledge) {
			letGo();
			man.mode = "stagger";
			man.vx = Math.sign(vx) * 90;
			timer = 0.7;
			return;
		}
		if (!isFriend && hat.isWorn && fuse === null) unlock("hat");
		const force = clamp(r / STICKY_RADIUS, 0.3, 1);
		loseHat(vx, vy);
		throwMan(clamp(vx * force, -900, 900), -200 - 300 * force);
	};

	const checkThrown = (cursor: Cursor | null) => {
		if (!thrown || balls.includes(thrown)) return;
		if (cursor && Math.hypot(cursor.x - thrown.x, cursor.y - thrown.y) < thrown.r + 30) say("hit");
		else if (cursor) unlock("dodge");
		thrown = null;
	};

	const step = (dt: number, cursor: Cursor | null, view: View, around: Surroundings) => {
		buildPause -= dt;
		unstickPause -= dt;
		sinceGrab += dt;
		stay -= dt;
		phraseFor -= dt;
		if (phraseFor <= 0) man.phrase = null;
		for (const missing of man.missing) missing.seconds -= dt;
		if (man.missing.some(({ seconds }) => seconds <= 0))
			man.missing = man.missing.filter(({ seconds }) => seconds > 0);
		stepHat(dt, view);
		checkThrown(cursor);

		timer -= dt;
		snowballPause -= dt;
		hangPause -= dt;

		if (man.mode === "away") {
			if (timer <= 0) spawn(view);
			return;
		}

		if (man.mode === "held") {
			if (!cursor) return;
			grip ??= { x: man.x - cursor.x, y: man.y - cursor.y };
			man.x = cursor.x + grip.x;
			man.y = cursor.y + grip.y;
			man.angle += (clamp(cursor.vx * 0.04, -40, 40) - man.angle) * Math.min(1, dt * 10);
			man.stride += dt * 16;
			return;
		}

		if (man.mode === "hang") return hang(dt, cursor);
		if (man.mode === "stuck") return turnInBall(dt);

		const isLost = man.y < view.top || man.y - MAN_HEIGHT > view.bottom;
		lostFor = isLost ? lostFor + dt : 0;
		if (lostFor > LOST_TIME) return leave(0);

		// The panel is gone or got narrower
		if (ledge && (!ledges.includes(ledge) || !isOver(ledge, man.x))) jump(0, 0);

		if (!ledge) fly(dt, cursor, view);
		else {
			if (man.mode === "dazed") lie(ledge, dt);
			else if (man.mode === "aim") aim(cursor);
			else if (man.mode === "roll" && !isScaredBy(cursor)) roll(ledge, dt, cursor);
			else if (man.mode === "sit") sit(dt, cursor, around.idleFor);
			else if (man.mode === "stagger" || (["dance", "cheer", "sad"].includes(man.mode) && !isScaredBy(cursor)))
				holdPose(dt, around.hasMusic);
			else move(ledge, dt, cursor, around, view);
			if (ledge) man.y = surfaceAt(ledge, man.x);
		}

		checkSnowballs(dt);
		if (ledge) checkRollers();
	};

	return { man, hat, grab, drop, step, leave, react, celebrate, onSnowmanBroken, isCalm };
};
