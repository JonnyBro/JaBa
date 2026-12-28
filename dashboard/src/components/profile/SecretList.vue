<script setup lang="ts">
import type { Secrets } from "@/api/types";
import SectionTitle from "@/components/common/SectionTitle.vue";

defineProps<{ secrets: Secrets }>();
</script>

<template>
	<section class="space-y-4">
		<SectionTitle
			:title="`${$t('secrets.title')} ${secrets.found.length} / ${secrets.total}`"
			:subtitle="$t('secrets.hint')"
		/>
		<ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
			<li v-for="id in secrets.found" :key="id" class="hud-panel p-3">
				<p class="font-hud">{{ $t(`secrets.names.${id}`) }}</p>
				<p class="text-sm text-muted-foreground">{{ $t(`secrets.descriptions.${id}`) }}</p>
			</li>
			<li
				v-for="n in secrets.total - secrets.found.length"
				:key="n"
				class="border border-dashed p-3 text-muted-foreground"
			>
				<p class="font-hud">???</p>
				<p class="text-sm">{{ $t("secrets.unknown") }}</p>
			</li>
		</ul>
	</section>
</template>
