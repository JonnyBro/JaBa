<script setup lang="ts">
import { createSnowfall, createSnowfield, SNOW_ABOVE, SNOW_BELOW, type Cursor, type Snowball } from "@/lib/snow";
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
import { computed, shallowRef, useTemplateRef, watch } from "vue";

const BALL_SIZE = 40;
const MAX_LEDGES = 60;
const MIN_PANEL_WIDTH = 120;
/** A panel this close above keeps the snow off the one below */
const ROOF_GAP = 40;
/** The throw is measured over this many milliseconds, one frame alone can be several times off */
const THROW_WINDOW = 80;

const { isDark } = useTheme();
const { heavySnow } = useWinter();
const reducedMotion = usePreferredReducedMotion();

const fallCanvas = useTemplateRef("fallCanvas");
const world = useTemplateRef("world");

const fall = createSnowfall();
const field = createSnowfield();
const { ledges, balls } = field;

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
	if (!width || !height || !fallCanvas.value) return;

	fitCanvas(fallCanvas.value, width, height);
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

const grab = (event: PointerEvent, ball: Snowball) => {
	if (event.button !== 0 || holdingPointer.value !== null) return;
	holdingPointer.value = event.pointerId;
	pointer = { x: event.clientX, y: event.clientY };
	trail = [];
	field.grab(ball);
};

const drop = () => {
	holdingPointer.value = null;

	const now = performance.now();
	const recent = trail.filter(({ time }) => now - time < THROW_WINDOW);
	const [first, last] = [recent[0], recent.at(-1)];
	const seconds = first && last ? Math.max(last.time - first.time, 16) / 1000 : 1;
	field.drop(first && last ? (last.x - first.x) / seconds : 0, first && last ? (last.y - first.y) / seconds : 0);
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

	field.step(dt, readCursor(dt, origin), origin.width, origin.height);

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
	field.drawPuffs(context, color.value, origin.left, origin.top);
});
</script>

<template>
	<canvas ref="fallCanvas" aria-hidden="true" class="pointer-events-none fixed inset-0 -z-10 size-full" />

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
