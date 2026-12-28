<script setup lang="ts">
import { buyItem } from "@/api";
import type { EconomyItem, GuildEconomy } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import EmptyState from "@/components/common/EmptyState.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import ItemInfo from "@/components/economy/ItemInfo.vue";
import { Button } from "@/components/ui/button";
import { useEconomyAction, useLockReason } from "@/composables/useEconomy";
import { formatNumber } from "@/lib/format";
import { useI18n } from "vue-i18n";

const props = defineProps<{ guildId: string; economy: GuildEconomy }>();

const { t } = useI18n();
const { busy, ask, offer, offerOpen, acceptOffer } = useEconomyAction(props.guildId);
const priceLock = useLockReason(() => props.economy);

const lockReason = (item: EconomyItem) => {
	if (item.hasRole) return t("economy.hasRole");
	if (item.stock === 0) return t("economy.soldOut");
	if (item.perUserLimit !== null && item.held >= item.perUserLimit) return t("economy.limitReached");

	return priceLock(item);
};

const askBuy = (item: EconomyItem) => {
	const name = `${item.emoji ?? ""} ${item.name}`.trim();

	ask({
		title: name,
		description: t("economy.itemConfirm", { n: formatNumber(item.price) }),
		confirm: t("economy.buy"),
		run: () => buyItem(props.guildId, item.id),
		done: t("economy.itemBought", { item: name }),
	});
};
</script>

<template>
	<section class="space-y-4">
		<SectionTitle :title="$t('economy.shop')" :subtitle="$t('economy.shopHint')" />

		<EmptyState v-if="!economy.shop.length" :title="$t('economy.shopEmpty')" />
		<div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
			<div v-for="item in economy.shop" :key="item.id" class="hud-panel flex flex-col gap-3 p-3">
				<ItemInfo :item="item" />
				<div class="text-sm text-muted-foreground">
					<p>{{ $t("economy.price", { n: formatNumber(item.price) }) }}</p>
					<p v-if="item.stock">{{ $t("economy.stock", { n: formatNumber(item.stock) }) }}</p>
					<p v-if="item.held">{{ $t("economy.held", { n: formatNumber(item.held) }) }}</p>
				</div>
				<div class="mt-auto space-y-2">
					<p v-if="lockReason(item)" class="text-sm text-destructive-foreground">{{ lockReason(item) }}</p>
					<Button size="sm" :disabled="busy || Boolean(lockReason(item))" @click="askBuy(item)">
						{{ $t("economy.buy") }}
					</Button>
				</div>
			</div>
		</div>

		<ConfirmDialog
			v-if="offer"
			v-model:open="offerOpen"
			:title="offer.title"
			:description="offer.description"
			:confirm-text="offer.confirm"
			:destructive="false"
			:loading="busy"
			@confirm="acceptOffer"
		/>
	</section>
</template>
