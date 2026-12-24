<script setup lang="ts">
import SectionTitle from "@/components/common/SectionTitle.vue";
import TabMenu from "@/components/common/TabMenu.vue";
import { usePageTitle } from "@/composables/usePageTitle";
import { cn } from "@/lib/utils";
import { Ban, ChartColumn, LayoutDashboard, Music, ScrollText, Server } from "@lucide/vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";

const { t } = useI18n();
const route = useRoute();

const tabs = [
	{ name: "owner", label: "owner.tabs.overview", icon: LayoutDashboard },
	{ name: "owner-servers", label: "owner.tabs.servers", icon: Server },
	{ name: "owner-lavalink", label: "owner.tabs.lavalink", icon: Music },
	{ name: "owner-stats", label: "owner.tabs.stats", icon: ChartColumn },
	{ name: "owner-blacklist", label: "owner.tabs.blacklist", icon: Ban },
	{ name: "owner-logs", label: "owner.tabs.logs", icon: ScrollText },
];

usePageTitle(() => {
	const tab = tabs.find(({ name }) => name === route.name);
	return tab ? [t(tab.label), t("header.owner")] : null;
});
</script>

<template>
	<div class="space-y-6">
		<SectionTitle :title="$t('owner.title')" :subtitle="$t('owner.subtitle')" />

		<TabMenu :groups="[{ tabs }]" class="md:hidden" />
		<nav class="hidden gap-1 border-b md:flex">
			<RouterLink
				v-for="tab in tabs"
				:key="tab.name"
				:to="{ name: tab.name }"
				:class="
					cn(
						'-mb-px shrink-0 border-b-2 border-transparent px-3 py-2 font-hud text-sm text-muted-foreground transition-colors hover:text-hl',
						route.name === tab.name && 'border-hl text-foreground',
					)
				"
			>
				{{ $t(tab.label) }}
			</RouterLink>
		</nav>

		<RouterView />
	</div>
</template>
