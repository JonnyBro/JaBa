<script setup lang="ts">
import Hint from "@/components/common/Hint.vue";
import { formatDate, formatDay } from "@/lib/format";
import { computed } from "vue";

type Point = { day: number; up: number; down?: number };

const NOON = 12 * 60 * 60 * 1000;

const props = defineProps<{
	title: string;
	points: Point[];
	up: string;
	/** Without it there's a single row of bars and no legend */
	down?: string;
	/** Text for one day in the tooltip */
	describe: (point: Point, day: string) => string;
	/** Text about the highest bars */
	peak: (up: number, down: number) => string;
}>();

// Both halves share one scale, so bars above and below the line can be compared
const scale = computed(() => {
	const up = Math.max(0, ...props.points.map(p => p.up));
	const down = Math.max(0, ...props.points.map(p => p.down ?? 0));
	const total = up + down || 1;

	return { up, down, upHeight: `${(up / total) * 100}%`, downHeight: `${(down / total) * 100}%` };
});

const height = (value: number, max: number) => ({
	height: `${max ? (value / max) * 100 : 0}%`,
	minHeight: value ? "2px" : "0",
});

// Days are UTC dates, noon keeps them on the same date in every timezone
const dayLabel = (day: number) => formatDay(day + NOON);
const describeDay = (point: Point) => props.describe(point, formatDate(point.day + NOON));
</script>

<template>
	<section class="hud-panel space-y-3 p-4">
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h3 class="hud-title text-lg">{{ title }}</h3>
			<div v-if="down" class="flex gap-4 text-sm text-muted-foreground">
				<span class="flex items-center gap-1.5">
					<span class="size-2.5 rounded-sm bg-[#2a78d6]" />
					{{ up }}
				</span>
				<span class="flex items-center gap-1.5">
					<span class="size-2.5 rounded-sm bg-[#eb6834]" />
					{{ down }}
				</span>
			</div>
		</div>

		<div class="flex h-56 gap-0.5" role="group" :aria-label="title">
			<Hint v-for="point in points" :key="point.day" :text="describeDay(point)">
				<div
					class="group flex h-full min-w-0 flex-1 cursor-default flex-col"
					tabindex="0"
					role="img"
					:aria-label="describeDay(point)"
				>
					<div class="flex items-end justify-center" :style="{ height: scale.upHeight }">
						<div
							class="w-full max-w-6 rounded-t-sm bg-[#2a78d6] transition-opacity group-hover:opacity-80"
							:style="height(point.up, scale.up)"
						/>
					</div>
					<div class="-mx-0.5 h-px shrink-0 bg-border" />
					<div class="flex justify-center" :style="{ height: scale.downHeight }">
						<div
							class="w-full max-w-6 rounded-b-sm bg-[#eb6834] transition-opacity group-hover:opacity-80"
							:style="height(point.down ?? 0, scale.down)"
						/>
					</div>
				</div>
			</Hint>
		</div>

		<div class="flex justify-between gap-2 font-hud text-xs text-muted-foreground">
			<span class="shrink-0">{{ dayLabel(points[0].day) }}</span>
			<span class="text-center">{{ peak(scale.up, scale.down) }}</span>
			<span class="shrink-0">{{ dayLabel(points[points.length - 1].day) }}</span>
		</div>
	</section>
</template>
