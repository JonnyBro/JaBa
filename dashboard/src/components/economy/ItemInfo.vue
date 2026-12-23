<script setup lang="ts">
import type { EconomyItem } from "@/api/types";
import { Badge } from "@/components/ui/badge";

defineProps<{ item: EconomyItem; count?: number }>();
</script>

<template>
	<div class="space-y-1">
		<p class="flex items-center justify-between gap-2 font-medium">
			<span class="truncate">{{ item.emoji }} {{ item.name }}</span>
			<Badge v-if="count" variant="outline" class="shrink-0">x{{ count }}</Badge>
		</p>
		<p v-if="item.description" class="text-sm wrap-break-word text-muted-foreground">{{ item.description }}</p>
		<p class="flex flex-wrap items-center gap-x-2 text-sm">
			<span>{{ item.effect ? $t(`shop.effects.${item.effect}`) : $t(`shop.types.${item.type}`) }}</span>
			<span v-if="item.role" class="inline-flex min-w-0 items-center gap-1.5">
				<span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: item.role.color }" />
				<span class="truncate">{{ item.role.name }}</span>
			</span>
			<span v-if="item.durationHours" class="text-muted-foreground">
				{{ $t("shop.hours", item.durationHours) }}
			</span>
		</p>
	</div>
</template>
