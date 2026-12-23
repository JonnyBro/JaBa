<script setup lang="ts">
import { buyPet, feedPet, getGuildEconomy, learnJob, renamePet, selectJob, selectPet } from "@/api";
import type { EconomyJob, EconomyPet, GuildEconomy, GuildInfo } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import StatTile from "@/components/common/StatTile.vue";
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
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/plugins/axios";
import { LoaderCircle, Pencil } from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const MAX_PET_NAME = 24;

const props = defineProps<{ guild: GuildInfo }>();

const { t } = useI18n();
const queryClient = useQueryClient();
const queryKey = ["guild", props.guild.id, "economy"];

const economy = useQuery({
	queryKey,
	queryFn: () => getGuildEconomy(props.guild.id),
	refetchInterval: 60_000,
});
const data = computed(() => economy.data.value);

const jobName = (job: EconomyJob) => t(`economy.jobNames.${job.id}`);
const petKind = (pet: EconomyPet) => t(`economy.petNames.${pet.id}`);

/** Why it can't be bought yet */
const lockReason = ({ price, level }: { price: number; level: number }) => {
	if (!data.value) return null;
	if (data.value.level < level) return t("economy.needLevel", { n: level });
	if (data.value.money < price) return t("economy.needCredits", { n: formatNumber(price - data.value.money) });

	return null;
};

type Offer = { title: string; description: string; confirm: string; run: () => Promise<GuildEconomy>; done: string };
const offer = ref<Offer | null>(null);
const offerOpen = ref(false);

const renaming = ref<EconomyPet | null>(null);
const renameOpen = ref(false);
const newName = ref("");

const action = useMutation({
	mutationFn: ({ run }: { run: () => Promise<GuildEconomy>; done: string }) => run(),
	onSuccess: (result, { done }) => {
		queryClient.setQueryData(queryKey, result);
		void queryClient.invalidateQueries({ queryKey: ["guild", props.guild.id, "me"] });
		toast.success(done);
		offerOpen.value = false;
		renameOpen.value = false;
	},
	onError: error => {
		toast.error(getErrorMessage(error));
		void economy.refetch();
	},
});
const busy = computed(() => action.isPending.value);

const askLearn = (job: EconomyJob) => {
	offer.value = {
		title: `${job.emoji} ${jobName(job)}`,
		description: t("economy.learnConfirm", { n: formatNumber(job.price) }),
		confirm: t("economy.learn"),
		run: () => learnJob(props.guild.id, job.id),
		done: t("economy.learned", { job: jobName(job) }),
	};
	offerOpen.value = true;
};

const askBuy = (pet: EconomyPet) => {
	offer.value = {
		title: `${pet.emoji} ${petKind(pet)}`,
		description: t("economy.buyConfirm", { n: formatNumber(pet.price), food: formatNumber(pet.food) }),
		confirm: t("economy.buy"),
		run: () => buyPet(props.guild.id, pet.id),
		done: t("economy.bought"),
	};
	offerOpen.value = true;
};

const askRename = (pet: EconomyPet) => {
	renaming.value = pet;
	newName.value = pet.owned?.name ?? "";
	renameOpen.value = true;
};

const saveName = () => {
	const pet = renaming.value;
	if (!pet || busy.value) return;

	action.mutate({ run: () => renamePet(props.guild.id, pet.id, newName.value), done: t("economy.renamed") });
};
</script>

<template>
	<ErrorState v-if="economy.isError.value && !data" :error="economy.error.value" @retry="economy.refetch()" />
	<Skeleton v-else-if="!data" class="h-96" />

	<div v-else class="space-y-8">
		<section class="grid gap-3 sm:grid-cols-2">
			<StatTile :label="$t('economy.cash')" :value="formatNumber(data.money)" :hint="$t('economy.cashHint')" />
			<StatTile :label="$t('economy.level')" :value="data.level" />
		</section>

		<section class="space-y-4">
			<SectionTitle :title="$t('economy.jobs')" :subtitle="$t('economy.jobsHint')" />
			<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
				<div
					v-for="job in data.jobs"
					:key="job.id"
					:class="cn('hud-panel flex flex-col gap-3 p-3', job.active && 'border-hl')"
				>
					<div class="space-y-1">
						<p class="flex items-center justify-between gap-2 font-medium">
							<span class="truncate">{{ job.emoji }} {{ jobName(job) }}</span>
							<Badge v-if="job.active" class="shrink-0">{{ $t("economy.jobActive") }}</Badge>
						</p>
						<p class="text-sm text-muted-foreground">
							{{ $t("economy.pay", { min: formatNumber(job.pay[0]), max: formatNumber(job.pay[1]) }) }}
						</p>
						<p v-if="!job.known" class="text-sm text-muted-foreground">
							{{ $t("economy.training", { n: formatNumber(job.price) }) }}
						</p>
					</div>

					<div v-if="!job.active" class="mt-auto space-y-2">
						<Button
							v-if="job.known"
							size="sm"
							variant="outline"
							:disabled="busy"
							@click="
								action.mutate({
									run: () => selectJob(guild.id, job.id),
									done: $t('economy.switched', { job: jobName(job) }),
								})
							"
						>
							{{ $t("economy.work") }}
						</Button>
						<template v-else>
							<p v-if="lockReason(job)" class="text-sm text-destructive">{{ lockReason(job) }}</p>
							<Button size="sm" :disabled="busy || Boolean(lockReason(job))" @click="askLearn(job)">
								{{ $t("economy.learn") }}
							</Button>
						</template>
					</div>
				</div>
			</div>
		</section>

		<section class="space-y-4">
			<SectionTitle :title="$t('economy.pets')" :subtitle="$t('economy.petsHint')" />
			<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
				<div
					v-for="pet in data.pets"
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
							<p :class="cn('text-sm', pet.owned.satiety ? 'text-muted-foreground' : 'text-destructive')">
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
								:disabled="busy || pet.owned.full || data.money < pet.owned.feedPrice"
								@click="
									action.mutate({
										run: () => feedPet(guild.id, pet.id),
										done: $t('economy.fed'),
									})
								"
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
									action.mutate({
										run: () => selectPet(guild.id, pet.id),
										done: $t('economy.petSwitched', { pet: pet.owned.name ?? petKind(pet) }),
									})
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
							<p v-if="lockReason(pet)" class="text-sm text-destructive">{{ lockReason(pet) }}</p>
							<Button size="sm" :disabled="busy || Boolean(lockReason(pet))" @click="askBuy(pet)">
								{{ $t("economy.buy") }}
							</Button>
						</div>
					</template>
				</div>
			</div>
		</section>

		<ConfirmDialog
			v-if="offer"
			v-model:open="offerOpen"
			:title="offer.title"
			:description="offer.description"
			:confirm-text="offer.confirm"
			:destructive="false"
			:loading="busy"
			@confirm="action.mutate(offer)"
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
	</div>
</template>
