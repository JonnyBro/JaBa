<script setup lang="ts">
import SantaHat from "@/components/winter/SantaHat.vue";
import { MAN_HEIGHT, MAN_WIDTH, type Gingerbread, type Hat } from "@/lib/gingerbread";
import { shallowRef, useTemplateRef } from "vue";

defineOptions({ inheritAttrs: false });
defineProps<{ friend?: boolean }>();

type Mode = Gingerbread["mode"];

const root = useTemplateRef("root");
const looseHat = useTemplateRef("looseHat");
const phrase = shallowRef<string | null>(null);

const FACES: Partial<Record<Mode, string>> = {
	run: "scared",
	held: "scared",
	thrown: "scared",
	stuck: "scared",
	dazed: "dazed",
	stagger: "dazed",
	sad: "sad",
};
const HOPS: Partial<Record<Mode, number>> = { walk: 2, run: 2, dance: 5, cheer: 9 };
const RAISED_ARMS: Partial<Record<Mode, number>> = {
	aim: 110,
	cheer: 110,
	sad: 125,
	roll: 45,
	dance: 65,
	run: 80,
	held: 80,
	thrown: 80,
	stuck: 80,
	stagger: 60,
};
const SWINGS: Partial<Record<Mode, number>> = {
	walk: 20,
	roll: 20,
	run: 32,
	held: 32,
	stuck: 32,
	dance: 18,
	hang: 14,
	sit: 12,
};

const getSink = ({ mode, isAsleep }: Gingerbread) => {
	// Lying on the side he's lower than standing
	if (mode === "dazed" || isAsleep) return (MAN_HEIGHT - MAN_WIDTH) / 2 + 5;
	// The legs hang over the edge of the panel
	return mode === "sit" ? 10 : 0;
};

/** Called every frame, so it changes the elements directly */
const draw = (man: Gingerbread, hat: Hat) => {
	if (!root.value) return;
	const { x, y, facing, stride, mode, isAsleep } = man;
	const { style, dataset, classList } = root.value;

	const isHanging = mode === "hang";
	const angle = isAsleep ? facing * 90 : man.angle;
	const wave = Math.sin(stride);
	const swing = mode === "jump" ? 25 : isAsleep ? 0 : wave * (SWINGS[mode] ?? 0);
	const armSwing = mode === "dance" ? wave * 50 : swing / 2;
	const hop = Math.abs(wave) * (HOPS[mode] ?? 0);
	const raise = RAISED_ARMS[mode] ?? 0;
	const greeting = mode === "idle" && man.isWaving ? 95 + Math.sin(performance.now() / 110) * 20 : 0;

	style.transform = `translate(${x - MAN_WIDTH / 2}px, ${y - MAN_HEIGHT - hop + getSink(man)}px)`;
	style.setProperty("--angle", `${angle}deg`);
	style.setProperty("--facing", String(facing));
	style.setProperty("--leg", `${swing}deg`);
	style.setProperty("--left-arm", `${raise ? raise + armSwing : swing}deg`);
	style.setProperty("--right-arm", `${raise ? armSwing - raise : greeting ? -greeting : swing}deg`);
	// Otherwise he would take the clicks meant for the page or for the ball
	style.pointerEvents = isHanging || mode === "stuck" ? "none" : "";

	classList.toggle("hanging", isHanging);
	classList.toggle("bareheaded", !hat.isWorn);
	// In the left half of the page there's more space on the right
	classList.toggle("on-right", x > (root.value.parentElement?.clientWidth ?? 0) / 2);
	for (const limb of ["left-arm", "right-arm", "left-leg", "right-leg"])
		classList.toggle(
			`no-${limb}`,
			man.missing.some(m => m.limb === limb),
		);

	const face = isAsleep ? "asleep" : isHanging && Math.abs(angle) > 40 ? "scared" : (FACES[mode] ?? "calm");
	if (dataset.face !== face) dataset.face = face;
	phrase.value = isAsleep ? "asleep" : man.phrase;

	if (!looseHat.value) return;
	looseHat.value.style.display = hat.isWorn ? "none" : "";
	looseHat.value.style.transform = `translate(${hat.x - 11}px, ${hat.y - 14}px) rotate(${hat.angle}deg)`;
};

defineExpose({ draw });
</script>

<template>
	<div v-if="!friend" ref="looseHat" class="pointer-events-none absolute top-0 left-0" style="display: none">
		<SantaHat class="w-5.5" />
	</div>
	<div
		ref="root"
		v-bind="$attrs"
		:class="['man', friend && 'friend']"
		:style="{ width: `${MAN_WIDTH}px`, height: `${MAN_HEIGHT}px` }"
	>
		<svg viewBox="0 0 40 48" class="size-full overflow-visible" fill="none" stroke-linecap="round">
			<g class="left-arm">
				<path d="M13 25 6 31" stroke="var(--dough-dark)" stroke-width="8" />
				<path d="m4.5 27.5 4 5" class="icing" />
			</g>
			<g class="right-arm">
				<path d="m27 25 7 6" stroke="var(--dough-dark)" stroke-width="8" />
				<path d="m35.5 27.5-4 5" class="icing" />
			</g>
			<g class="long-arms">
				<path d="M12 25Q3 8 17-11M28 25Q37 8 23-11" stroke="var(--dough-dark)" stroke-width="6" />
				<path d="m12-9 4 4m12-4-4 4" class="icing" />
			</g>
			<g class="left-leg">
				<path d="M16 34v9" stroke="var(--dough-dark)" stroke-width="8.5" />
				<path d="M13.5 43h5" class="icing" />
			</g>
			<g class="right-leg">
				<path d="M24 34v9" stroke="var(--dough-dark)" stroke-width="8.5" />
				<path d="M21.5 43h5" class="icing" />
			</g>
			<rect x="11.5" y="19" width="17" height="19" rx="7" fill="var(--dough)" />
			<circle cx="20" cy="11.5" r="10.5" fill="var(--dough)" />
			<path d="M13.5 21.500q3.25 2.5 6.5 0t6.5 0" stroke="var(--scarf)" stroke-width="2.5" />
			<circle cx="20" cy="27.5" r="1.5" fill="rgb(60 160 90)" />
			<circle cx="20" cy="33" r="1.5" fill="rgb(215 35 40)" />

			<SantaHat v-if="!friend" class="hat" x="-31" y="-10" width="25" height="17.5" />
			<g v-else fill="rgb(236 72 153)">
				<path d="M20 1 12-3v8zM20 1l8-4v8z" />
				<circle cx="20" cy="1" r="2" />
			</g>

			<g class="face calm">
				<circle cx="16.5" cy="10" r="1.5" fill="white" />
				<circle cx="23.5" cy="10" r="1.5" fill="white" />
				<path d="M15.5 14.500q4.5 4 9 0" class="icing" />
			</g>
			<g class="face scared">
				<g fill="white">
					<circle cx="16" cy="9.5" r="2.75" />
					<circle cx="24" cy="9.5" r="2.75" />
					<ellipse cx="20" cy="16.5" rx="2" ry="2.5" />
				</g>
				<circle cx="16" cy="9.5" r="1.1" fill="rgb(50 30 15)" />
				<circle cx="24" cy="9.5" r="1.1" fill="rgb(50 30 15)" />
			</g>
			<g class="face sad">
				<circle cx="16.5" cy="10" r="1.5" fill="white" />
				<circle cx="23.5" cy="10" r="1.5" fill="white" />
				<path d="M16 16.5q4-3.5 8 0" class="icing" />
			</g>
			<g class="face asleep">
				<path d="M14.5 10q2 2 4 0m3 0q2 2 4 0M18.5 15.5h3" class="icing" />
			</g>
			<g class="face dazed">
				<path d="m14.5 8 3 3m0-3-3 3m8-3 3 3m0-3-3 3M16.5 16h7" class="icing" />
			</g>
		</svg>
		<span v-if="phrase" class="phrase border bg-popover px-1.5 py-0.5 text-xs text-popover-foreground">
			{{ $t(`gingerbread.${phrase}`) }}
		</span>
	</div>
</template>

<style scoped>
/* Waits above the page until the first frame, like the snowballs */
.man {
	--dough: rgb(190 118 62);
	--dough-dark: rgb(176 106 54);
	--scarf: rgb(215 35 40);
	transform: translateY(-200px);
}

/* He's small and runs away, so the grab area is wider than the picture */
.man::before {
	content: "";
	position: absolute;
	inset: -8px;
}

.friend {
	--dough: rgb(124 74 44);
	--dough-dark: rgb(108 62 36);
	--scarf: rgb(56 152 236);
}

.phrase {
	position: absolute;
	top: -6px;
	left: calc(100% + 4px);
	pointer-events: none;
	white-space: nowrap;
}

.on-right .phrase {
	right: calc(100% + 4px);
	left: auto;
}

/* When he lies down, his hat would touch the phrase */
.man[data-face="asleep"] .phrase {
	top: -16px;
}

/* The pompom hangs behind him */
.hat {
	transform: scaleX(-1);
}

.man > svg {
	transform: rotate(var(--angle, 0deg)) scaleX(var(--facing, 1));
}

.icing {
	stroke: white;
	stroke-width: 1.5;
}

.left-arm {
	transform-origin: 13px 25px;
	transform: rotate(var(--left-arm, 0deg));
}

.right-arm {
	transform-origin: 27px 25px;
	transform: rotate(var(--right-arm, 0deg));
}

.left-leg {
	transform-origin: 16px 34px;
	transform: rotate(var(--leg, 0deg));
}

.right-leg {
	transform-origin: 24px 34px;
	transform: rotate(calc(var(--leg, 0deg) * -1));
}

.long-arms,
.hanging .left-arm,
.hanging .right-arm,
.bareheaded .hat,
.no-left-arm .left-arm,
.no-right-arm .right-arm,
.no-left-leg .left-leg,
.no-right-leg .right-leg {
	display: none;
}

.hanging .long-arms {
	display: inline;
}

.face {
	display: none;
}

.man[data-face="calm"] .calm,
.man[data-face="scared"] .scared,
.man[data-face="sad"] .sad,
.man[data-face="asleep"] .asleep,
.man[data-face="dazed"] .dazed {
	display: inline;
}
</style>
