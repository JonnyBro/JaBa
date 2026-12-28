<script setup lang="ts">
import { giftItem, sellItem, useItem as consumeItem } from "@/api";
import type { EconomyItem, GuildEconomy, Recipient } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import EmptyState from "@/components/common/EmptyState.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import ItemInfo from "@/components/economy/ItemInfo.vue";
import RecipientSelect from "@/components/economy/RecipientSelect.vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useEconomyAction } from "@/composables/useEconomy";
import { formatNumber, formatRelative } from "@/lib/format";
import { LoaderCircle } from "@lucide/vue";
import { ref } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{ guildId: string; economy: GuildEconomy }>();

const { t } = useI18n();
const gift = ref<EconomyItem | null>(null);
const giftOpen = ref(false);
const recipient = ref<Recipient | null>(null);

const { busy, act, ask, offer, offerOpen, acceptOffer } = useEconomyAction(
	props.guildId,
	() => (giftOpen.value = false),
);

const itemName = (item: EconomyItem) => `${item.emoji ?? ""} ${item.name}`.trim();

const askSell = (item: EconomyItem) =>
	ask({
		title: itemName(item),
		description: t("economy.sellConfirm", { n: formatNumber(item.sellPrice ?? 0) }),
		confirm: t("economy.sell"),
		run: () => sellItem(props.guildId, item.id),
		done: t("economy.sold", { item: itemName(item), n: formatNumber(item.sellPrice ?? 0) }),
	});

const askGift = (item: EconomyItem) => {
	gift.value = item;
	recipient.value = null;
	giftOpen.value = true;
};

const sendGift = () => {
	const item = gift.value;
	const target = recipient.value;
	if (!item || !target) return;

	act(
		() => giftItem(props.guildId, item.id, target.id),
		t("economy.gifted", { item: itemName(item), name: target.displayName }),
	);
};
</script>

<template>
	<section class="space-y-4">
		<SectionTitle :title="$t('economy.inventory')" />

		<div v-if="economy.effects.length" class="flex flex-wrap gap-2">
			<Badge v-for="effect in economy.effects" :key="effect.effect" variant="secondary">
				{{ $t(`shop.effects.${effect.effect}`) }}:
				{{ $t("economy.effectUntil", { time: formatRelative(effect.until) }) }}
			</Badge>
		</div>

		<EmptyState
			v-if="!economy.inventory.length"
			:title="$t('economy.inventoryEmpty')"
			:description="$t('economy.inventoryEmptyHint')"
		/>
		<div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
			<div v-for="item in economy.inventory" :key="item.id" class="hud-panel flex flex-col gap-3 p-3">
				<ItemInfo :item="item" :count="item.held" />
				<div class="mt-auto flex flex-wrap gap-2">
					<Button
						v-if="item.type === 'consumable'"
						size="sm"
						:disabled="busy"
						@click="
							act(() => consumeItem(guildId, item.id), $t('economy.itemUsed', { item: itemName(item) }))
						"
					>
						{{ $t("economy.useItem") }}
					</Button>
					<Button size="sm" variant="outline" :disabled="busy" @click="askGift(item)">
						{{ $t("economy.gift") }}
					</Button>
					<Button
						v-if="item.sellPrice !== null"
						size="sm"
						variant="outline"
						:disabled="busy"
						@click="askSell(item)"
					>
						{{ $t("economy.sellFor", { n: formatNumber(item.sellPrice) }) }}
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

		<Dialog v-model:open="giftOpen">
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{{ $t("economy.giftTitle", { item: gift ? itemName(gift) : "" }) }}</DialogTitle>
					<DialogDescription>{{ $t("economy.giftHint") }}</DialogDescription>
				</DialogHeader>
				<RecipientSelect v-model="recipient" :guild-id="guildId" />
				<DialogFooter>
					<Button :disabled="busy || !recipient" @click="sendGift">
						<LoaderCircle v-if="busy" class="animate-spin" />
						{{ $t("economy.gift") }}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	</section>
</template>
