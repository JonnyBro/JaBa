<script setup lang="ts">
import ErrorState from "@/components/common/ErrorState.vue";
import StatTile from "@/components/common/StatTile.vue";
import CardPanel from "@/components/profile/CardPanel.vue";
import { Skeleton } from "@/components/ui/skeleton";
import { useGuildEconomy } from "@/composables/useEconomy";
import { formatNumber } from "@/lib/format";

const props = defineProps<{ guildId: string }>();

const economy = useGuildEconomy(props.guildId);
</script>

<template>
	<div v-if="economy.data.value" class="space-y-6">
		<StatTile
			:label="$t('economy.cash')"
			:value="formatNumber(economy.data.value.money)"
			class="sm:w-fit sm:min-w-52"
		/>
		<CardPanel :guild-id="guildId" :economy="economy.data.value" />
	</div>
	<ErrorState v-else-if="economy.isError.value" :error="economy.error.value" @retry="economy.refetch()" />
	<Skeleton v-else class="h-96" />
</template>
