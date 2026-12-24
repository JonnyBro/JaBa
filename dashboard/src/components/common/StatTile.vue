<script setup lang="ts">
import HudIcon, { type HudIconName } from "@/components/icons/HudIcon.vue";
import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "vue";
import Hint from "./Hint.vue";

const props = defineProps<{
	label: string;
	value: string | number;
	hint?: string;
	tip?: string;
	icon?: HudIconName;
	class?: HTMLAttributes["class"];
}>();
</script>

<template>
	<Hint :text="tip">
		<div
			:class="cn('hud-panel flex flex-col gap-1 px-4 py-3', tip && 'cursor-help', props.class)"
			:tabindex="tip ? 0 : undefined"
		>
			<span class="flex items-center gap-1.5 font-hud text-sm text-muted-foreground sm:truncate">
				<HudIcon v-if="icon" :name="icon" class="size-3.5" />
				{{ label }}
			</span>
			<span class="font-hud text-2xl leading-none wrap-anywhere sm:truncate sm:text-3xl">
				<slot>{{ value }}</slot>
			</span>
			<span v-if="hint" class="text-sm text-muted-foreground sm:truncate">{{ hint }}</span>
		</div>
	</Hint>
</template>
