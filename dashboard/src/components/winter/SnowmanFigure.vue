<script setup lang="ts">
import { getHeight, getMiddles, SNOWMAN_PARTS, type Snowman } from "@/lib/snowman";
import { computed } from "vue";

const props = defineProps<{ snowman: Snowman }>();

const radii = computed(() => props.snowman.radii);
const middles = computed(() => getMiddles(radii.value));
const isDone = computed(() => radii.value.length === SNOWMAN_PARTS);
const size = computed(() => ({
	width: `${Math.max(...radii.value) * 2}px`,
	height: `${getHeight(radii.value)}px`,
}));
</script>

<template>
	<!-- The element is moved to the feet of the snowman, the picture grows up from there -->
	<div class="snowman">
		<div class="absolute bottom-0 -translate-x-1/2" :style="size" />
		<svg width="1" height="1" class="pointer-events-none absolute overflow-visible">
			<g v-if="isDone" :transform="`translate(0 ${-middles[1]}) scale(${radii[1] / 9})`">
				<path
					class="sprout"
					d="m-7-2-10-7m3 2-1-4M7-2l10-7m-3 2 1-4"
					fill="none"
					stroke="rgb(120 80 50)"
					stroke-width="1.75"
					stroke-linecap="round"
				/>
			</g>
			<circle
				v-for="(r, i) in radii"
				:key="i"
				:cy="-middles[i]"
				:r="r"
				fill="currentColor"
				stroke="rgb(150 170 200)"
				stroke-width="0.75"
			/>
			<template v-if="isDone">
				<g :transform="`translate(0 ${-middles[1]}) scale(${radii[1] / 9})`" class="fill-[rgb(40_40_45)]">
					<circle cy="-2" r="1.2" />
					<circle cy="3" r="1.2" />
				</g>
				<g :transform="`translate(0 ${-middles[2]}) scale(${radii[2] / 7})`">
					<g class="sprout">
						<circle cx="-2.5" cy="-1.5" r="1" fill="rgb(40 40 45)" />
						<circle cx="2.5" cy="-1.5" r="1" fill="rgb(40 40 45)" />
						<path d="m0 0 8 1.5-8 1z" fill="rgb(240 130 40)" />
						<path d="M-6-5.5H6l-1.5-7h-9z" fill="rgb(70 90 150)" />
					</g>
				</g>
			</template>
		</svg>
	</div>
</template>

<style scoped>
/* Waits above the page until the first frame, like the snowballs */
.snowman {
	transform: translateY(-300px);
}

.sprout {
	animation: sprout 0.45s cubic-bezier(0.3, 1.6, 0.6, 1);
}

@keyframes sprout {
	from {
		transform: scale(0);
	}
}
</style>
