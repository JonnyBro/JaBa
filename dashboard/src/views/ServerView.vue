<script setup lang="ts">
import ErrorState from "@/components/common/ErrorState.vue";
import TabMenu from "@/components/common/TabMenu.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useGuild } from "@/composables/useGuild";
import { usePageTitle } from "@/composables/usePageTitle";
import { formatNumber } from "@/lib/format";
import { MANAGE_GROUPS, MEMBER_GROUP } from "@/lib/server-tabs";
import { cn } from "@/lib/utils";
import { ArrowLeft } from "@lucide/vue";
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

// These start with a heading of their own
const TITLED_TABS = [
	"server-profile",
	"server-economy-settings",
	"server-gameservers",
	"server-honeypot",
	"server-modlog",
	"server-starboard",
	"server-stats",
	"server-suggestions",
	"server-temp-voice",
	"server-tickets",
];

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const guild = useGuild();

const canManage = computed(() => Boolean(guild.data.value?.canManage));
const groups = computed(() => (canManage.value ? [MEMBER_GROUP, ...MANAGE_GROUPS] : [MEMBER_GROUP]));
const current = computed(() => groups.value.flatMap(group => group.tabs).find(tab => tab.name === route.name));
const isMemberTab = computed(() => MEMBER_GROUP.tabs.some(tab => tab.name === route.name));

usePageTitle(() => (guild.data.value && current.value ? [t(current.value.label), guild.data.value.name] : null));

watch(
	() => guild.data.value,
	data => {
		if (data && !data.canManage && !isMemberTab.value)
			void router.replace({ name: "server-profile", params: { id: data.id } });
	},
	{ immediate: true },
);
</script>

<template>
	<div class="space-y-6">
		<Button as-child variant="ghost" size="sm" class="-ml-2">
			<RouterLink :to="{ name: 'servers' }">
				<ArrowLeft />
				{{ $t("server.back") }}
			</RouterLink>
		</Button>

		<ErrorState v-if="guild.isError.value" :error="guild.error.value" @retry="guild.refetch()" />

		<Skeleton v-else-if="guild.isPending.value" class="h-24" />

		<template v-else-if="guild.data.value">
			<section class="hud-panel hud-edge flex items-center gap-4 p-4">
				<UserAvatar :name="guild.data.value.name" :src="guild.data.value.icon" class="size-16" />
				<div class="min-w-0">
					<h1 class="line-clamp-2 font-hud text-2xl wrap-anywhere sm:text-3xl">
						{{ guild.data.value.name }}
					</h1>
					<p class="text-muted-foreground">
						{{ $t("server.members", { n: formatNumber(guild.data.value.memberCount) }) }}
					</p>
				</div>
			</section>

			<div class="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-6">
				<TabMenu :groups="groups" class="lg:hidden" />

				<nav class="sticky top-20 hidden space-y-4 lg:block">
					<div v-for="group in groups" :key="group.label" class="space-y-1">
						<p class="px-3 text-xs tracking-wide text-muted-foreground uppercase">{{ $t(group.label) }}</p>
						<RouterLink
							v-for="tab in group.tabs"
							:key="tab.name"
							:to="{ name: tab.name, params: { id: guild.id.value } }"
							:class="
								cn(
									'flex items-center gap-2 border-l-2 border-transparent px-3 py-1.5 font-hud text-sm text-muted-foreground transition-colors hover:text-hl',
									route.name === tab.name && 'border-hl bg-muted/50 text-foreground',
								)
							"
						>
							<component :is="tab.icon" class="size-4 shrink-0" />
							<span class="truncate">{{ $t(tab.label) }}</span>
						</RouterLink>
					</div>
				</nav>

				<div class="mt-6 min-w-0 lg:mt-0">
					<h2 v-if="current && !TITLED_TABS.includes(current.name)" class="mb-4 hidden hud-title lg:block">
						{{ $t(current.label) }}
					</h2>
					<RouterView v-if="canManage || isMemberTab" :guild="guild.data.value" />
				</div>
			</div>
		</template>
	</div>
</template>
