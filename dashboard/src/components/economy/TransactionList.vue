<script setup lang="ts">
import type { GuildEconomy } from "@/api/types";
import EmptyState from "@/components/common/EmptyState.vue";
import { formatDateTime, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

defineProps<{ transactions: GuildEconomy["transactions"] }>();
</script>

<template>
	<div class="space-y-3">
		<h3 class="hud-title text-lg">{{ $t("economy.transactions") }}</h3>
		<EmptyState v-if="!transactions.length" :title="$t('economy.transactionsEmpty')" />
		<ul v-else class="hud-panel divide-y">
			<li
				v-for="(entry, i) in transactions"
				:key="i"
				class="flex items-center justify-between gap-3 px-3 py-2 text-sm"
			>
				<div class="min-w-0">
					<p class="truncate">{{ entry.user }}</p>
					<p class="text-xs text-muted-foreground">{{ formatDateTime(entry.date) }}</p>
				</div>
				<span
					:class="
						cn(
							'shrink-0 font-hud',
							entry.type === 'got'
								? 'text-emerald-700 dark:text-emerald-400'
								: 'text-destructive-foreground',
						)
					"
				>
					{{ entry.type === "got" ? "+" : "-" }}{{ formatNumber(entry.amount) }}
				</span>
			</li>
		</ul>
	</div>
</template>
