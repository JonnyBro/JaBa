<script setup lang="ts">
import type { GuildInfo } from "@/api/types";
import ErrorState from "@/components/common/ErrorState.vue";
import StatTile from "@/components/common/StatTile.vue";
import BankPanel from "@/components/economy/BankPanel.vue";
import GoalPanel from "@/components/economy/GoalPanel.vue";
import InventoryPanel from "@/components/economy/InventoryPanel.vue";
import JobsPanel from "@/components/economy/JobsPanel.vue";
import LotteryPanel from "@/components/economy/LotteryPanel.vue";
import MarketPanel from "@/components/economy/MarketPanel.vue";
import PetsPanel from "@/components/economy/PetsPanel.vue";
import RolePanel from "@/components/economy/RolePanel.vue";
import ShopPanel from "@/components/economy/ShopPanel.vue";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useGuildEconomy } from "@/composables/useEconomy";
import { useRouteQuery } from "@/composables/useRouteQuery";
import { formatNumber, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { computed } from "vue";

const PANELS = {
	bank: BankPanel,
	shop: ShopPanel,
	inventory: InventoryPanel,
	market: MarketPanel,
	jobs: JobsPanel,
	pets: PetsPanel,
	role: RolePanel,
	lottery: LotteryPanel,
	goal: GoalPanel,
};
type Section = keyof typeof PANELS;
const SECTIONS = Object.keys(PANELS) as Section[];
// These keep all their texts together, so the name is inside too
const NESTED = new Set<Section>(["role", "lottery", "goal", "market"]);

const props = defineProps<{ guild: GuildInfo }>();

const economy = useGuildEconomy(props.guild.id);
const data = computed(() => economy.data.value);

const query = useRouteQuery("section", "bank");
// The server can turn these two off
const sections = computed(() => SECTIONS.filter(name => (name !== "role" && name !== "lottery") || data.value?.[name]));
const section = computed<Section>(() => sections.value.find(name => name === query.value) ?? "bank");

const isReady = (until: number) => until <= Date.now();
</script>

<template>
	<ErrorState v-if="economy.isError.value && !data" :error="economy.error.value" @retry="economy.refetch()" />
	<Skeleton v-else-if="!data" class="h-96" />

	<div v-else class="space-y-6">
		<section class="grid grid-cols-2 gap-3 sm:grid-cols-3">
			<StatTile :label="$t('economy.cash')" :value="formatNumber(data.money)" />
			<StatTile :label="$t('economy.bank')" :value="formatNumber(data.bank)" />
			<StatTile :label="$t('economy.level')" :value="data.level" class="max-sm:col-span-2" />
		</section>

		<section
			v-if="data.commands.length"
			class="hud-panel flex flex-col gap-x-8 gap-y-2 px-4 py-3 text-sm sm:flex-row sm:flex-wrap"
		>
			<p v-for="{ name, readyAt } in data.commands" :key="name" class="flex justify-between gap-2">
				<span class="font-hud">/{{ name }}</span>
				<span
					:class="cn(isReady(readyAt) ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')"
				>
					{{ isReady(readyAt) ? $t("economy.ready") : formatRelative(readyAt) }}
				</span>
			</p>
			<p v-if="data.dailyStreak" class="text-muted-foreground sm:ml-auto">
				{{ $t("economy.streak", { n: data.dailyStreak }) }}
			</p>
		</section>

		<div class="flex flex-wrap gap-2">
			<Button
				v-for="name in sections"
				:key="name"
				size="sm"
				:variant="section === name ? 'default' : 'outline'"
				@click="query = name"
			>
				{{ $t(NESTED.has(name) ? `economy.${name}.title` : `economy.${name}`) }}
			</Button>
		</div>

		<component :is="PANELS[section]" :guild-id="guild.id" :economy="data" />
	</div>
</template>
