<script setup lang="ts">
import { getStats, loginUrl } from "@/api";
import jabaAscii from "@/assets/jaba-ascii.txt?raw";
import SectionTitle from "@/components/common/SectionTitle.vue";
import StatTile from "@/components/common/StatTile.vue";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/composables/useAuth";
import { formatCompact, formatDuration, formatPing } from "@/lib/format";
import { ChevronRight, Coins, Gamepad2, Music, Plus, Server, ShieldCheck, TrendingUp, Users } from "@lucide/vue";
import { useQuery } from "@tanstack/vue-query";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { DiscordIcon } from "vue3-simple-icons";

const FEATURES = [
	{ name: "music", icon: Music },
	{ name: "economy", icon: Coins },
	{ name: "levels", icon: TrendingUp },
	{ name: "moderation", icon: ShieldCheck },
	{ name: "community", icon: Users },
	{ name: "servers", icon: Gamepad2 },
];

const { t } = useI18n();
const { isLoggedIn } = useAuth();
const { data: stats } = useQuery({ queryKey: ["stats"], queryFn: getStats, refetchInterval: 30_000 });

const asciiLines = jabaAscii.trimEnd().split("\n");
const asciiWidth = Math.max(...asciiLines.map(l => l.length));

const tiles = computed(() => [
	{ label: t("home.stats.servers"), value: formatCompact(stats.value?.guilds) },
	{ label: t("home.stats.users"), value: formatCompact(stats.value?.users) },
	{ label: t("home.stats.commands"), value: formatCompact(stats.value?.commands) },
	{ label: t("home.stats.uptime"), value: formatDuration(stats.value?.uptime) },
	{ label: t("home.stats.ping"), value: stats.value ? formatPing(stats.value.ping) : "-" },
	{
		label: t("home.stats.music"),
		value: formatCompact(stats.value?.music.playing),
		hint: stats.value ? t("home.stats.musicHint", { n: stats.value.music.players }) : undefined,
	},
]);
</script>

<template>
	<div class="space-y-10">
		<section
			class="hud-panel hud-edge relative flex flex-col gap-6 overflow-hidden p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between"
		>
			<svg
				aria-hidden="true"
				:viewBox="`0 0 ${asciiWidth * 6} ${asciiLines.length * 10}`"
				class="pointer-events-none absolute inset-y-0 right-0 h-full translate-x-1/2 fill-foreground font-mono mask-[linear-gradient(to_right,transparent,black_25%)] text-[10px] opacity-20 select-none"
			>
				<text v-for="(line, i) in asciiLines" :key="i" :y="(i + 1) * 10" class="whitespace-pre">
					{{ line }}
				</text>
			</svg>
			<div class="relative space-y-3">
				<h1 class="font-hud text-5xl sm:text-6xl">JaBa</h1>
				<p class="max-w-xl text-lg text-muted-foreground">{{ $t("home.intro") }}</p>
			</div>

			<div class="relative flex flex-wrap gap-2 lg:justify-end">
				<Button v-if="stats" as="a" :href="stats.invite" target="_blank" rel="noopener" variant="outline">
					<Plus />
					{{ $t("home.invite") }}
				</Button>
				<Button v-if="isLoggedIn" as-child>
					<RouterLink :to="{ name: 'servers' }">
						<Server />
						{{ $t("home.myServers") }}
					</RouterLink>
				</Button>
				<Button v-else as="a" :href="loginUrl('/servers')">
					<DiscordIcon class="size-4" />
					{{ $t("common.signIn") }}
				</Button>
			</div>
		</section>

		<section class="space-y-4">
			<SectionTitle :title="$t('home.features.title')">
				<Button as-child variant="ghost" size="sm">
					<RouterLink :to="{ name: 'commands' }">
						{{ $t("home.features.commands") }}
						<ChevronRight />
					</RouterLink>
				</Button>
			</SectionTitle>
			<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
				<div v-for="feature in FEATURES" :key="feature.name" class="hud-panel space-y-2 p-4">
					<h3 class="flex items-center gap-2 font-hud text-lg">
						<component :is="feature.icon" class="size-5 shrink-0 text-hl" />
						{{ $t(`home.features.${feature.name}.title`) }}
					</h3>
					<p class="text-muted-foreground">{{ $t(`home.features.${feature.name}.text`) }}</p>
				</div>
			</div>
		</section>

		<section class="space-y-4">
			<SectionTitle :title="$t('home.title')" :subtitle="stats ? `v${stats.version}` : undefined" />
			<div class="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
				<StatTile
					v-for="tile in tiles"
					:key="tile.label"
					:label="tile.label"
					:value="tile.value"
					:hint="tile.hint"
				/>
			</div>
		</section>
	</div>
</template>
