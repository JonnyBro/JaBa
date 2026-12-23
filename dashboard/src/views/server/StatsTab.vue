<script setup lang="ts">
import type { GuildDetails } from "@/api/types";
import SectionTitle from "@/components/common/SectionTitle.vue";
import ActivityStats from "@/components/stats/ActivityStats.vue";
import EconomyStats from "@/components/stats/EconomyStats.vue";
import { Button } from "@/components/ui/button";
import { useRouteQuery } from "@/composables/useRouteQuery";
import { computed } from "vue";

const RANGES = [7, 30, 90];
const SECTIONS = {
	activity: { component: ActivityStats, texts: "activityStats" },
	economy: { component: EconomyStats, texts: "economyStats" },
};
type Section = keyof typeof SECTIONS;

defineProps<{ guild: GuildDetails }>();

const sectionQuery = useRouteQuery("section", "activity");
const section = computed<Section>(() => (sectionQuery.value === "economy" ? "economy" : "activity"));

const daysQuery = useRouteQuery("days", 30);
const days = computed(() => RANGES.find(range => range === daysQuery.value) ?? 30);
</script>

<template>
	<div class="space-y-6">
		<div class="flex flex-wrap justify-between gap-2">
			<div class="flex flex-wrap gap-2">
				<Button
					v-for="(item, name) in SECTIONS"
					:key="name"
					size="sm"
					:variant="section === name ? 'default' : 'outline'"
					@click="sectionQuery = name"
				>
					{{ $t(`${item.texts}.title`) }}
				</Button>
			</div>
			<div class="flex gap-2">
				<Button
					v-for="range in RANGES"
					:key="range"
					size="sm"
					:variant="days === range ? 'default' : 'outline'"
					@click="daysQuery = range"
				>
					{{ $t("owner.stats.days", { n: range }) }}
				</Button>
			</div>
		</div>

		<SectionTitle
			:title="$t(`${SECTIONS[section].texts}.title`)"
			:subtitle="$t(`${SECTIONS[section].texts}.hint`)"
		/>

		<component :is="SECTIONS[section].component" :guild-id="guild.id" :days="days" />
	</div>
</template>
