<script setup lang="ts">
import GingerbreadMan from "@/components/winter/GingerbreadMan.vue";
import MusicListener from "@/components/winter/MusicListener.vue";
import SnowmanFigure from "@/components/winter/SnowmanFigure.vue";
import { useGingerbreadReward } from "@/composables/useGingerbreadReward";
import { useSecrets } from "@/composables/useSecrets";
import { createFireworks } from "@/lib/fireworks";
import { createGingerbread, MAN_HEIGHT, type Gingerbread } from "@/lib/gingerbread";
import { onReaction, unlock } from "@/lib/gingerbread-events";
import { createSnowmen } from "@/lib/snowman";
import {
	createSnowfall,
	createSnowfield,
	MAX_RADIUS,
	SNOW_ABOVE,
	SNOW_BELOW,
	type Cursor,
	type Snowball,
} from "@/lib/snow";
import { useTheme } from "@/lib/theme";
import { useWinter } from "@/lib/winter";
import {
	useEventListener,
	useIntervalFn,
	useMutationObserver,
	usePreferredReducedMotion,
	useRafFn,
	useResizeObserver,
} from "@vueuse/core";
import { computed, shallowRef, useTemplateRef, watch, type ComponentPublicInstance } from "vue";

const BALL_SIZE = 40;
const MAX_LEDGES = 60;
const MIN_PANEL_WIDTH = 120;
/** A panel this close above keeps the snow off the one below */
const ROOF_GAP = 40;
/** The throw is measured over this many milliseconds, one frame alone can be several times off */
const THROW_WINDOW = 80;

const { isDark } = useTheme();
const { heavySnow, gingerbread } = useWinter();
const reducedMotion = usePreferredReducedMotion();
const hasMan = computed(() => gingerbread.value && reducedMotion.value !== "reduce");

const fallCanvas = useTemplateRef("fallCanvas");
const puffCanvas = useTemplateRef("puffCanvas");
const world = useTemplateRef("world");
const manView = useTemplateRef("manView");
const friendView = useTemplateRef("friendView");

const fall = createSnowfall();
const field = createSnowfield();
const { ledges, balls } = field;
const builder = createSnowmen(field, {
	onBreak: ({ fromUser }) => {
		if (!fromUser && hasMan.value) gingerbreadMan.onSnowmanBroken();
	},
	onBuild: () => gingerbreadMan.react("joy"),
});
const { snowmen } = builder;
const gingerbreadMan = createGingerbread(field, { builder, getRival: (): Gingerbread => friend.man });
const friend = createGingerbread(field, { builder, isFriend: true, getRival: (): Gingerbread => gingerbreadMan.man });
const men = [gingerbreadMan, friend];
const fireworks = createFireworks();

const { guildId, claim } = useGingerbreadReward();
useSecrets();
const hasMusic = shallowRef(false);

onReaction(reaction => men.forEach(({ react }) => react(reaction)));

let lastAction = performance.now();
useEventListener(window, ["pointermove", "pointerdown", "keydown", "wheel"], () => (lastAction = performance.now()), {
	passive: true,
});

// Otherwise a ball in his hands would hang in the air
watch(hasMan, () => {
	gingerbreadMan.leave(1);
	friend.leave(60);
});

watch(
	heavySnow,
	isHeavy => {
		fall.setHeavy(isHeavy);
		field.setHeavy(isHeavy);
	},
	{ immediate: true },
);

// White snow can't be seen on the light theme
const color = computed(() => (isDark.value ? "238 240 244" : "184 202 228"));

watch(color, () => ledges.forEach(l => (l.isDirty = true)));

const fittedWidths = new WeakMap<HTMLCanvasElement, number>();

const fitCanvas = (canvas: HTMLCanvasElement, width: number, height: number) => {
	const ratio = Math.min(window.devicePixelRatio, 2);
	canvas.width = Math.round(width * ratio);
	canvas.height = Math.round(height * ratio);
	canvas.getContext("2d")?.setTransform(ratio, 0, 0, ratio, 0, 0);
};

useResizeObserver(fallCanvas, ([entry]) => {
	const { width, height } = entry.contentRect;
	if (!width || !height || !fallCanvas.value || !puffCanvas.value) return;

	fitCanvas(fallCanvas.value, width, height);
	fitCanvas(puffCanvas.value, width, height);
	fall.resize(width, height);
});

const findPanels = () => {
	const panels = [...document.querySelectorAll<HTMLElement>("main .hud-panel")]
		.filter(el => !el.parentElement?.closest(".hud-panel, .fixed"))
		.map(el => ({ el, rect: el.getBoundingClientRect() }))
		.filter(
			({ rect }) =>
				rect.width >= MIN_PANEL_WIDTH &&
				rect.height > 0 &&
				rect.bottom > -window.innerHeight &&
				rect.top < window.innerHeight * 2,
		);

	const hasRoof = (rect: DOMRect) =>
		panels.some(
			({ rect: other }) =>
				other.bottom <= rect.top + 1 &&
				rect.top - other.bottom < ROOF_GAP &&
				other.left < rect.right &&
				other.right > rect.left,
		);

	return panels.slice(0, MAX_LEDGES).map(({ el, rect }) => ({ el, hasRoof: hasRoof(rect) }));
};

let isStale = true;

useIntervalFn(() => (isStale = true), 300);
// Without it the snow of the previous page would hang in the air until the next interval
useMutationObserver(document.querySelector("main"), () => (isStale = true), { childList: true, subtree: true });

let pointer: { x: number; y: number } | null = null;
let lastPointer: { x: number; y: number } | null = null;
let speed = { x: 0, y: 0 };
let trail: { x: number; y: number; time: number }[] = [];

const holdingPointer = shallowRef<number | null>(null);

type Holder = Pick<typeof gingerbreadMan, "drop">;
let holder: Holder = field;

const hold = (event: PointerEvent, newHolder: Holder) => {
	if (event.button !== 0 || holdingPointer.value !== null) return false;
	holdingPointer.value = event.pointerId;
	pointer = { x: event.clientX, y: event.clientY };
	trail = [];
	holder = newHolder;
	return true;
};

const grab = (event: PointerEvent, ball: Snowball) => {
	if (hold(event, field)) field.grab(ball);
};

const grabMan = (event: PointerEvent, man: typeof gingerbreadMan) => {
	if (!hold(event, man)) return;
	man.grab();
	void claim();
};

const drop = () => {
	holdingPointer.value = null;

	const now = performance.now();
	const recent = trail.filter(({ time }) => now - time < THROW_WINDOW);
	const [first, last] = [recent[0], recent.at(-1)];
	const seconds = first && last ? Math.max(last.time - first.time, 16) / 1000 : 1;
	holder.drop(first && last ? (last.x - first.x) / seconds : 0, first && last ? (last.y - first.y) / seconds : 0);
};

useEventListener(window, "pointermove", event => {
	if (holdingPointer.value !== null) {
		if (event.pointerId !== holdingPointer.value) return;
		pointer = { x: event.clientX, y: event.clientY };
		trail.push({ ...pointer, time: event.timeStamp });
		if (trail.length > 100) trail.shift();
		// The button could be released where the page doesn't get events
		if (!event.buttons) drop();
		return;
	}

	const isSelecting = event.pointerType === "mouse" && event.buttons !== 0;
	// Dialogs and the header can be right above the snow
	const isOverPage =
		event.target instanceof Element && (event.target.closest("main") || world.value?.contains(event.target));
	pointer = isOverPage && !isSelecting ? { x: event.clientX, y: event.clientY } : null;
});
useEventListener(window, ["pointerup", "pointercancel"], event => {
	if (event.pointerId === holdingPointer.value) drop();
	if (event.pointerType !== "mouse") pointer = null;
});
useEventListener(document.documentElement, "pointerleave", () => {
	if (holdingPointer.value === null) pointer = null;
});

/** Speed is measured on the screen, otherwise scrolling would throw the balls */
const readCursor = (dt: number, origin: DOMRect): Cursor | null => {
	if (!pointer) {
		lastPointer = null;
		speed = { x: 0, y: 0 };
		return null;
	}

	if (lastPointer)
		speed = {
			x: speed.x * 0.6 + ((pointer.x - lastPointer.x) / dt) * 0.4,
			y: speed.y * 0.6 + ((pointer.y - lastPointer.y) / dt) * 0.4,
		};
	else speed = { x: 0, y: 0 };

	lastPointer = pointer;
	return { x: pointer.x - origin.left, y: pointer.y - origin.top, vx: speed.x, vy: speed.y };
};

let hadPuffs = false;

useRafFn(({ delta }) => {
	if (!world.value) return;

	if (isStale) {
		isStale = false;
		field.setPanels(findPanels());
	}

	// After a pause in a background tab delta is huge and the balls would fly through the panels
	const dt = Math.min(Math.max(delta, 1), 32) / 1000;
	const origin = world.value.getBoundingClientRect();

	for (const ledge of ledges) {
		const rect = ledge.el.getBoundingClientRect();
		// Zero size means the panel was just removed, the next scan drops it
		if (rect.width) field.place(ledge, rect.left - origin.left, rect.top - origin.top, rect.width, rect.height);
	}

	const cursor = readCursor(dt, origin);
	builder.step(dt);
	const heldMan = men.find(({ man }) => man.mode === "held");
	field.step(dt, heldMan ? null : cursor, origin.width, origin.height);

	if (hasMan.value) {
		const { width, height, top } = origin;
		const view = { top: -top, bottom: window.innerHeight - top, width, height };
		const around = { idleFor: (performance.now() - lastAction) / 1000, hasMusic: hasMusic.value };
		if (cursor) cursor.hasSnowball = field.isArmed();
		for (const man of men) man.step(dt, !heldMan || man === heldMan ? cursor : null, view, around);

		const { x, y } = gingerbreadMan.man;
		const places = ledges
			.filter(l => l.width && l.y > view.top + 200 && l.y < view.bottom)
			.map(l => ({ x: l.x + Math.random() * l.width, y: l.y }));
		const source = gingerbreadMan.isCalm() ? { x: x + 16, y: y - MAN_HEIGHT / 2 } : null;
		if (fireworks.step(dt, new Date(), source, places)) {
			men.forEach(({ celebrate }) => celebrate());
			unlock("newYear");
		}

		manView.value?.draw(gingerbreadMan.man, gingerbreadMan.hat);
		friendView.value?.draw(friend.man, friend.hat);
	}

	for (const ledge of ledges) {
		const { canvas, width } = ledge;
		if (!canvas || !width) continue;

		canvas.style.transform = `translate(${ledge.x}px, ${ledge.y - SNOW_ABOVE}px)`;
		if (!ledge.isDirty) continue;

		if (fittedWidths.get(canvas) !== width) {
			fittedWidths.set(canvas, width);
			canvas.style.width = `${width}px`;
			fitCanvas(canvas, width, SNOW_ABOVE + SNOW_BELOW);
		}

		const context = canvas.getContext("2d");
		if (context) field.drawLedge(context, ledge, color.value);
		ledge.isDirty = false;
	}

	for (const { el, x, y } of snowmen) if (el) el.style.transform = `translate(${x}px, ${y + 2}px)`;

	if (balls.some(({ r }) => r >= MAX_RADIUS)) unlock("snowball");
	for (const { el, x, y, r } of balls)
		if (el) {
			const scale = (r * 2) / BALL_SIZE;
			el.style.transform = `translate(${x - BALL_SIZE / 2}px, ${y - BALL_SIZE / 2}px) scale(${scale})`;
			el.style.setProperty("--scale", String(scale));
		}

	const context = fallCanvas.value?.getContext("2d");
	if (!context) return;
	context.clearRect(0, 0, window.innerWidth, window.innerHeight);
	if (reducedMotion.value !== "reduce") fall.draw(context, color.value, dt);

	const puffContext = puffCanvas.value?.getContext("2d");
	const hasPuffs = field.hasPuffs() || fireworks.isActive();
	if (!puffContext || (!hadPuffs && !hasPuffs)) return;
	hadPuffs = hasPuffs;
	puffContext.clearRect(0, 0, window.innerWidth, window.innerHeight);
	field.drawPuffs(puffContext, color.value, origin.left, origin.top);
	fireworks.draw(puffContext, origin.left, origin.top);
});
</script>

<template>
	<canvas ref="fallCanvas" aria-hidden="true" class="pointer-events-none fixed inset-0 -z-10 size-full" />
	<canvas ref="puffCanvas" aria-hidden="true" class="pointer-events-none fixed inset-0 z-30 size-full" />

	<!-- While a ball is held the layer covers the page, so buttons under the cursor don't react -->
	<div
		ref="world"
		aria-hidden="true"
		:class="[
			'absolute inset-0 z-30 overflow-clip select-none',
			holdingPointer === null ? 'pointer-events-none' : 'cursor-grabbing',
		]"
	>
		<div
			v-for="ball in balls"
			:key="ball.id"
			:ref="el => (ball.el = el as HTMLElement | null)"
			:class="[
				'snowball pointer-events-auto absolute top-0 left-0 touch-none rounded-full',
				holdingPointer === null ? 'cursor-grab' : 'cursor-grabbing',
			]"
			:style="{ width: `${BALL_SIZE}px`, height: `${BALL_SIZE}px`, backgroundColor: `rgb(${color})` }"
			@pointerdown="grab($event, ball)"
			@mousedown.prevent
		/>
		<SnowmanFigure
			v-for="snowman in snowmen"
			:key="snowman.id"
			:ref="view => (snowman.el = (view as ComponentPublicInstance | null)?.$el ?? null)"
			:snowman="snowman"
			class="pointer-events-auto absolute top-0 left-0 cursor-pointer"
			:style="{ color: `rgb(${color})` }"
			@click="builder.smash(snowman, true)"
			@mousedown.prevent
		/>
		<template v-if="hasMan">
			<GingerbreadMan
				ref="friendView"
				friend
				:class="[
					'pointer-events-auto absolute top-0 left-0 touch-none',
					holdingPointer === null ? 'cursor-grab' : 'cursor-grabbing',
				]"
				@pointerdown="grabMan($event, friend)"
				@mousedown.prevent
			/>
			<GingerbreadMan
				ref="manView"
				:class="[
					'pointer-events-auto absolute top-0 left-0 touch-none',
					holdingPointer === null ? 'cursor-grab' : 'cursor-grabbing',
				]"
				@pointerdown="grabMan($event, gingerbreadMan)"
				@mousedown.prevent
			/>
			<MusicListener v-if="guildId" :key="guildId" v-model="hasMusic" :guild-id="guildId" />
		</template>
		<canvas
			v-for="ledge in ledges"
			:key="ledge.id"
			:ref="el => (ledge.canvas = el as HTMLCanvasElement | null)"
			class="ledge absolute top-0 left-0"
			:style="{ height: `${SNOW_ABOVE + SNOW_BELOW}px` }"
		/>
	</div>
</template>

<style scoped>
/* New balls wait above the page until the first frame moves them into place */
.snowball {
	transform: translateY(-200px);
}

/* Small balls are hard to hit, so the grab area is always 8px wider than the ball */
.snowball::before {
	content: "";
	position: absolute;
	inset: calc(-8px / var(--scale, 1));
	border-radius: inherit;
}

/* fade-in from tw-animate-css also animates transform, so the snow would slide in from the corner */
.ledge {
	animation: snow-appear 0.5s;
}

@keyframes snow-appear {
	from {
		opacity: 0;
	}
}
</style>
