interface Point {
	x: number;
	y: number;
}

interface Particle extends Point {
	vx: number;
	vy: number;
	life: number;
	hue: number;
}

const GRAVITY = 260;
const SPARKS = 46;

const random = (min: number, max: number) => min + Math.random() * (max - min);

export const createFireworks = () => {
	const rockets: Particle[] = [];
	const sparks: Particle[] = [];
	let pause = 8;
	let isShow = false;

	const launch = ({ x, y }: Point) =>
		rockets.push({
			x,
			y,
			vx: random(-60, 60),
			vy: -random(420, 620),
			life: random(0.7, 1),
			hue: random(0, 360),
		});

	const explode = ({ x, y, hue }: Particle) => {
		for (let i = 0; i < SPARKS; i++) {
			const angle = (i / SPARKS) * Math.PI * 2;
			const speed = random(60, 230);
			sparks.push({
				x,
				y,
				vx: Math.cos(angle) * speed,
				vy: Math.sin(angle) * speed,
				life: random(0.8, 1.4),
				hue: hue + random(-20, 20),
			});
		}
	};

	/** `source` launches single rockets on both holidays, `places` are for the show in the first minute of the year.
	 * Returns true when the show starts */
	const step = (dt: number, date: Date, source: Point | null, places: Point[]) => {
		const isEve = date.getMonth() === 11 && date.getDate() === 31;
		const isFirstDay = date.getMonth() === 0 && date.getDate() === 1;
		const wasShow = isShow;
		isShow = isFirstDay && date.getHours() === 0 && date.getMinutes() === 0;

		pause -= dt;
		if (isShow && pause > 1) pause = 0;
		if (pause <= 0)
			if (isShow && places.length) {
				launch(places[Math.floor(Math.random() * places.length)]);
				pause = random(0.25, 0.7);
			} else if ((isEve || isFirstDay) && source) {
				launch(source);
				pause = random(40, 90);
			}

		for (let i = rockets.length - 1; i >= 0; i--) {
			const rocket = rockets[i];
			rocket.life -= dt;
			rocket.x += rocket.vx * dt;
			rocket.y += rocket.vy * dt;
			sparks.push({ ...rocket, vx: random(-20, 20), vy: random(20, 80), life: 0.35 });
			if (rocket.life > 0) continue;
			explode(rocket);
			rockets.splice(i, 1);
		}

		for (let i = sparks.length - 1; i >= 0; i--) {
			const spark = sparks[i];
			spark.life -= dt;
			spark.vx *= Math.exp(-1.6 * dt);
			spark.vy = spark.vy * Math.exp(-1.6 * dt) + GRAVITY * dt;
			spark.x += spark.vx * dt;
			spark.y += spark.vy * dt;
			if (spark.life <= 0) sparks.splice(i, 1);
		}

		return isShow && !wasShow;
	};

	const draw = (ctx: CanvasRenderingContext2D, offsetX: number, offsetY: number) => {
		for (const { x, y, life, hue } of sparks) {
			ctx.globalAlpha = Math.min(1, life * 1.5);
			ctx.fillStyle = `hsl(${hue} 95% 62%)`;
			ctx.beginPath();
			ctx.arc(x + offsetX, y + offsetY, 1.7, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	};

	return { step, draw, isActive: () => rockets.length + sparks.length > 0 };
};
