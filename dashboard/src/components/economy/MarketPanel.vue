<script setup lang="ts">
import { bidOnLot, buyLot, cancelLot, createLot } from "@/api";
import type { GuildEconomy, MarketGoods, MarketLot } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import EmptyState from "@/components/common/EmptyState.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEconomyAction, useLockReason } from "@/composables/useEconomy";
import { formatNumber, formatRelative } from "@/lib/format";
import { LoaderCircle } from "@lucide/vue";
import { computed, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";

const KINDS = ["all", "fish", "items"] as const;
const TYPES = ["all", "sale", "auction"] as const;

const props = defineProps<{ guildId: string; economy: GuildEconomy }>();

const { t } = useI18n();
const sellOpen = ref(false);
const bidOpen = ref(false);
const { busy, act, ask, offer, offerOpen, acceptOffer } = useEconomyAction(props.guildId, () => {
	sellOpen.value = false;
	bidOpen.value = false;
});
const lockReason = useLockReason(() => props.economy);

const market = computed(() => props.economy.market);

const goodsName = ({ emoji, fish, name }: MarketGoods) =>
	`${emoji ?? ""} ${fish ? t(`economy.market.fish.${fish}`) : name}`.trim();
const lotName = (lot: MarketLot) => `${goodsName(lot.goods)} x${lot.quantity}`;

const mine = ref(false);
const search = ref("");
const kind = ref<(typeof KINDS)[number]>("all");
const type = ref<(typeof TYPES)[number]>("all");

const lots = computed(() => {
	const text = search.value.trim().toLowerCase();

	return market.value.lots.filter(
		lot =>
			(!mine.value || lot.own) &&
			(kind.value === "all" || (kind.value === "fish") === !!lot.goods.fish) &&
			(type.value === "all" || (type.value === "auction") === lot.auction) &&
			goodsName(lot.goods).toLowerCase().includes(text),
	);
});

const priceKey = (lot: MarketLot) => (lot.hasBid ? "bid" : lot.auction ? "startPrice" : "price");
const lotLock = (lot: MarketLot) =>
	lot.own || lot.leading ? null : lockReason({ price: lot.auction ? lot.minBid : lot.price, level: 0 });

const askBuy = (lot: MarketLot) =>
	ask({
		title: lotName(lot),
		description: t("economy.market.buyConfirm", { n: formatNumber(lot.price) }),
		confirm: t("economy.market.buy"),
		run: () => buyLot(props.guildId, lot.id),
		done: t("economy.market.bought", { item: lotName(lot) }),
	});

const askCancel = (lot: MarketLot) =>
	ask({
		title: lotName(lot),
		description: t("economy.market.cancelConfirm"),
		confirm: t("economy.market.cancel"),
		run: () => cancelLot(props.guildId, lot.id),
		done: t("economy.market.cancelled"),
	});

const isAmount = (value: number | "", min: number, max: number) =>
	Number.isInteger(value) && Number(value) >= min && Number(value) <= max;

const bidLotId = ref<string | null>(null);
// Taken from the fresh data, so the open form sees new bids from others
const bidLot = computed(() => market.value.lots.find(lot => lot.id === bidLotId.value));
// Vue turns number inputs into numbers, but an emptied one gives back ""
const amount = ref<number | "">("");
const canBid = computed(() => !!bidLot.value && isAmount(amount.value, bidLot.value.minBid, props.economy.money));

const askBid = (lot: MarketLot) => {
	bidLotId.value = lot.id;
	amount.value = lot.minBid;
	bidOpen.value = true;
};

const placeBid = () => {
	const lot = bidLot.value;
	const bid = Number(amount.value);
	if (!lot || busy.value || !canBid.value) return;

	act(() => bidOnLot(props.guildId, lot.id, bid), t("economy.market.bidDone"));
};

const form = reactive<{ goods: string; type: string; quantity: number | ""; price: number | "" }>({
	goods: "",
	type: "sale",
	quantity: 1,
	price: "",
});
const selected = computed(() => market.value.goods.find(({ id }) => id === form.goods));
const payout = computed(() => Number(form.price) - Math.ceil((Number(form.price) * market.value.fee) / 100));
const canSell = computed(
	() =>
		!!selected.value &&
		isAmount(form.quantity, 1, selected.value.quantity) &&
		isAmount(form.price, 1, market.value.maxPrice),
);

const askSell = () => {
	Object.assign(form, { goods: market.value.goods[0]?.id ?? "", type: "sale", quantity: 1, price: "" });
	sellOpen.value = true;
};

const sell = () => {
	if (busy.value || !canSell.value) return;

	const body = {
		goods: form.goods,
		quantity: Number(form.quantity),
		auction: form.type === "auction",
		price: Number(form.price),
	};
	act(() => createLot(props.guildId, body), t("economy.market.created"));
};
</script>

<template>
	<section class="space-y-4">
		<SectionTitle :title="$t('economy.market.title')" :subtitle="$t('economy.market.hint')">
			<Button @click="askSell">{{ $t("economy.market.sell") }}</Button>
		</SectionTitle>

		<div v-if="market.lots.length" class="flex flex-wrap items-center gap-2">
			<Input
				v-model="search"
				class="w-full sm:w-56"
				:placeholder="$t('economy.market.search')"
				:aria-label="$t('economy.market.search')"
			/>
			<Select v-model="kind">
				<SelectTrigger :aria-label="$t('economy.market.goods')"><SelectValue /></SelectTrigger>
				<SelectContent>
					<SelectItem v-for="name in KINDS" :key="name" :value="name">
						{{ $t(`economy.market.kinds.${name}`) }}
					</SelectItem>
				</SelectContent>
			</Select>
			<Select v-model="type">
				<SelectTrigger :aria-label="$t('economy.market.type')"><SelectValue /></SelectTrigger>
				<SelectContent>
					<SelectItem v-for="name in TYPES" :key="name" :value="name">
						{{ $t(`economy.market.types.${name}`) }}
					</SelectItem>
				</SelectContent>
			</Select>
			<Button size="sm" :variant="mine ? 'outline' : 'default'" @click="mine = false">
				{{ $t("economy.market.all") }}
			</Button>
			<Button size="sm" :variant="mine ? 'default' : 'outline'" @click="mine = true">
				{{ $t("economy.market.mine") }}
			</Button>
		</div>

		<EmptyState
			v-if="!market.lots.length"
			:title="$t('economy.market.empty')"
			:description="$t('economy.market.emptyHint')"
		/>
		<EmptyState v-else-if="!lots.length" :title="$t('economy.market.notFound')" />
		<div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
			<div v-for="lot in lots" :key="lot.id" class="hud-panel flex flex-col gap-3 p-3">
				<p class="flex items-center justify-between gap-2 font-medium">
					<span class="truncate">{{ lotName(lot) }}</span>
					<Badge variant="outline" class="shrink-0">
						{{ $t(`economy.market.types.${lot.auction ? "auction" : "sale"}`) }}
					</Badge>
				</p>
				<div class="space-y-1 text-sm text-muted-foreground">
					<p class="text-base text-foreground">
						{{ $t(`economy.market.${priceKey(lot)}`, { n: formatNumber(lot.price) }) }}
					</p>
					<p v-if="lot.own">{{ $t("economy.market.payout", { n: formatNumber(lot.payout) }) }}</p>
					<p v-else class="flex items-center gap-1.5">
						<UserAvatar :name="lot.seller.name" :src="lot.seller.avatar" class="size-5" />
						<span class="truncate">{{ $t("economy.market.seller", { name: lot.seller.name }) }}</span>
					</p>
					<p>{{ $t("economy.market.ends", { time: formatRelative(lot.endsAt) }) }}</p>
				</div>
				<div class="mt-auto space-y-2">
					<p v-if="lot.leading" class="text-sm text-emerald-700 dark:text-emerald-400">
						{{ $t("economy.market.leading") }}
					</p>
					<p v-else-if="lot.own && lot.hasBid" class="text-sm text-muted-foreground">
						{{ $t("economy.market.hasBid") }}
					</p>
					<p v-else-if="lotLock(lot)" class="text-sm text-destructive-foreground">{{ lotLock(lot) }}</p>
					<Button
						v-if="lot.own"
						size="sm"
						variant="outline"
						:disabled="busy || lot.hasBid"
						@click="askCancel(lot)"
					>
						{{ $t("economy.market.cancel") }}
					</Button>
					<Button
						v-else-if="lot.auction"
						size="sm"
						:disabled="busy || lot.leading || Boolean(lotLock(lot))"
						@click="askBid(lot)"
					>
						{{ $t("economy.market.placeBid") }}
					</Button>
					<Button v-else size="sm" :disabled="busy || Boolean(lotLock(lot))" @click="askBuy(lot)">
						{{ $t("economy.market.buy") }}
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

		<Dialog v-model:open="bidOpen">
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{{ bidLot ? lotName(bidLot) : $t("economy.market.placeBid") }}</DialogTitle>
					<DialogDescription>{{ $t("economy.market.bidHint") }}</DialogDescription>
				</DialogHeader>
				<form class="space-y-4" @submit.prevent="placeBid">
					<div class="space-y-2">
						<Label for="market-bid">{{ $t("economy.market.yourBid") }}</Label>
						<Input id="market-bid" v-model="amount" type="number" :min="bidLot?.minBid" step="1" />
						<p v-if="bidLot" class="text-sm text-muted-foreground">
							{{ $t("economy.market.minBid", { n: formatNumber(bidLot.minBid) }) }}
						</p>
					</div>
					<DialogFooter>
						<Button type="submit" :disabled="busy || !canBid">
							<LoaderCircle v-if="busy" class="animate-spin" />
							{{ $t("economy.market.placeBid") }}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>

		<Dialog v-model:open="sellOpen">
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{{ $t("economy.market.sell") }}</DialogTitle>
					<DialogDescription>
						{{ $t("economy.market.sellHint", { fee: market.fee, max: market.maxLots }) }}
					</DialogDescription>
				</DialogHeader>
				<p v-if="!market.goods.length">{{ $t("economy.market.noGoods") }}</p>
				<form v-else class="space-y-4" @submit.prevent="sell">
					<div class="space-y-2">
						<Label for="market-goods">{{ $t("economy.market.goods") }}</Label>
						<Select v-model="form.goods">
							<SelectTrigger id="market-goods" class="w-full"><SelectValue /></SelectTrigger>
							<SelectContent>
								<SelectItem v-for="goods in market.goods" :key="goods.id" :value="goods.id">
									{{ goodsName(goods) }} x{{ goods.quantity }}
								</SelectItem>
							</SelectContent>
						</Select>
					</div>
					<div class="space-y-2">
						<Label for="market-type">{{ $t("economy.market.type") }}</Label>
						<Select v-model="form.type">
							<SelectTrigger id="market-type" class="w-full"><SelectValue /></SelectTrigger>
							<SelectContent>
								<SelectItem value="sale">{{ $t("economy.market.types.sale") }}</SelectItem>
								<SelectItem value="auction">{{ $t("economy.market.types.auction") }}</SelectItem>
							</SelectContent>
						</Select>
						<p class="text-sm text-muted-foreground">{{ $t(`economy.market.${form.type}Hint`) }}</p>
					</div>
					<div class="space-y-2">
						<Label for="market-quantity">
							{{ $t("economy.market.quantity", { n: formatNumber(selected?.quantity ?? 1) }) }}
						</Label>
						<Input
							id="market-quantity"
							v-model="form.quantity"
							type="number"
							min="1"
							:max="selected?.quantity"
							step="1"
						/>
					</div>
					<div class="space-y-2">
						<Label for="market-price">{{ $t("economy.market.lotPrice") }}</Label>
						<Input
							id="market-price"
							v-model="form.price"
							type="number"
							min="1"
							:max="market.maxPrice"
							step="1"
						/>
						<p v-if="form.price" class="text-sm text-muted-foreground">
							{{ $t("economy.market.get", { n: formatNumber(payout) }) }}
						</p>
					</div>
					<DialogFooter>
						<Button type="submit" :disabled="busy || !canSell">
							<LoaderCircle v-if="busy" class="animate-spin" />
							{{ $t("economy.market.sell") }}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	</section>
</template>
