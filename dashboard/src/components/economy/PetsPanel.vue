<script setup lang="ts">
import { buyPet, feedPet, renamePet, selectPet } from "@/api";
import type { EconomyPet, GuildEconomy } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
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
import { useEconomyAction, useLockReason } from "@/composables/useEconomy";
import { formatNumber, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { LoaderCircle, Pencil } from "@lucide/vue";
import { ref } from "vue";
import { useI18n } from "vue-i18n";

const MAX_PET_NAME = 24;

const props = defineProps<{ guildId: string; economy: GuildEconomy }>();

const { t } = useI18n();
const renaming = ref<EconomyPet | null>(null);
const renameOpen = ref(false);
const newName = ref("");

const { busy, act, ask, offer, offerOpen, acceptOffer } = useEconomyAction(
	props.guildId,
	() => (renameOpen.value = false),
);
const lockReason = useLockReason(() => props.economy);

const petKind = (pet: EconomyPet) => t(`economy.petNames.${pet.id}`);

const askBuy = (pet: EconomyPet) =>
	ask({
		title: `${pet.emoji} ${petKind(pet)}`,
		description: t("economy.buyConfirm", { n: formatNumber(pet.price), food: formatNumber(pet.food) }),
		confirm: t("economy.buy"),
		run: () => buyPet(props.guildId, pet.id),
		done: t("economy.bought"),
	});

const askRename = (pet: EconomyPet) => {
	renaming.value = pet;
	newName.value = pet.owned?.name ?? "";
	renameOpen.value = true;
};

const saveName = () => {
	const pet = renaming.value;
	if (pet && !busy.value) act(() => renamePet(props.guildId, pet.id, newName.value), t("economy.renamed"));
};
</script>

<template>
	<section class="space-y-4">
		<SectionTitle :title="$t('economy.pets')" :subtitle="$t('economy.petsHint')" />
		<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
			<div
				v-for="pet in economy.pets"
				:key="pet.id"
				:class="cn('hud-panel flex flex-col gap-3 p-3', pet.active && 'border-hl')"
			>
				<div class="space-y-1">
					<div class="flex min-h-8 items-center gap-2 font-medium">
						<span class="truncate">{{ pet.emoji }} {{ pet.owned?.name ?? petKind(pet) }}</span>
						<Button
							v-if="pet.owned"
							size="icon-sm"
							variant="ghost"
							:disabled="busy"
							:title="$t('economy.rename')"
							:aria-label="$t('economy.rename')"
							@click="askRename(pet)"
						>
							<Pencil />
						</Button>
						<Badge v-if="pet.active" class="ml-auto shrink-0">{{ $t("economy.petActive") }}</Badge>
					</div>
					<p v-if="pet.owned?.name" class="text-sm text-muted-foreground">{{ petKind(pet) }}</p>
					<ul class="text-sm">
						<li v-for="bonus in pet.bonuses" :key="bonus.type">
							{{ $t(`economy.petBonus.${bonus.type}`, { n: bonus.percent }) }}
						</li>
					</ul>
				</div>

				<template v-if="pet.owned">
					<div class="space-y-1">
						<div class="h-2 overflow-hidden rounded-full bg-muted">
							<div class="h-full bg-hl" :style="{ width: `${pet.owned.satiety * 100}%` }" />
						</div>
						<p
							:class="
								cn(
									'text-sm',
									pet.owned.satiety ? 'text-muted-foreground' : 'text-destructive-foreground',
								)
							"
						>
							{{
								pet.owned.satiety
									? $t("economy.petHungryAt", { time: formatRelative(pet.owned.fedUntil) })
									: $t("economy.petHungry")
							}}
						</p>
					</div>
					<div class="mt-auto flex flex-wrap gap-2">
						<Button
							size="sm"
							:disabled="busy || pet.owned.full || economy.money < pet.owned.feedPrice"
							@click="act(() => feedPet(guildId, pet.id), $t('economy.fed'))"
						>
							{{
								pet.owned.full
									? $t("economy.full")
									: $t("economy.feed", { n: formatNumber(pet.owned.feedPrice) })
							}}
						</Button>
						<Button
							v-if="!pet.active"
							size="sm"
							variant="outline"
							:disabled="busy"
							@click="
								act(
									() => selectPet(guildId, pet.id),
									$t('economy.petSwitched', { pet: pet.owned.name ?? petKind(pet) }),
								)
							"
						>
							{{ $t("economy.petSelect") }}
						</Button>
					</div>
				</template>

				<template v-else>
					<div class="text-sm text-muted-foreground">
						<p>{{ $t("economy.price", { n: formatNumber(pet.price) }) }}</p>
						<p>{{ $t("economy.food", { n: formatNumber(pet.food) }) }}</p>
					</div>
					<div class="mt-auto space-y-2">
						<p v-if="lockReason(pet)" class="text-sm text-destructive-foreground">{{ lockReason(pet) }}</p>
						<Button size="sm" :disabled="busy || Boolean(lockReason(pet))" @click="askBuy(pet)">
							{{ $t("economy.buy") }}
						</Button>
					</div>
				</template>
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

		<Dialog v-model:open="renameOpen">
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{{ $t("economy.rename") }}</DialogTitle>
					<DialogDescription>{{ $t("economy.nameHint") }}</DialogDescription>
				</DialogHeader>
				<form class="space-y-4" @submit.prevent="saveName">
					<Input
						v-model="newName"
						:maxlength="MAX_PET_NAME"
						:placeholder="renaming ? petKind(renaming) : undefined"
						:aria-label="$t('economy.name')"
					/>
					<DialogFooter>
						<Button type="submit" :disabled="busy">
							<LoaderCircle v-if="busy" class="animate-spin" />
							{{ $t("common.save") }}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	</section>
</template>
