<script setup lang="ts">
import { learnJob, selectJob } from "@/api";
import type { EconomyJob, GuildEconomy } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useEconomyAction, useLockReason } from "@/composables/useEconomy";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useI18n } from "vue-i18n";

const props = defineProps<{ guildId: string; economy: GuildEconomy }>();

const { t } = useI18n();
const { busy, act, ask, offer, offerOpen, acceptOffer } = useEconomyAction(props.guildId);
const lockReason = useLockReason(() => props.economy);

const jobName = (job: EconomyJob) => t(`economy.jobNames.${job.id}`);

const askLearn = (job: EconomyJob) =>
	ask({
		title: `${job.emoji} ${jobName(job)}`,
		description: t("economy.learnConfirm", { n: formatNumber(job.price) }),
		confirm: t("economy.learn"),
		run: () => learnJob(props.guildId, job.id),
		done: t("economy.learned", { job: jobName(job) }),
	});
</script>

<template>
	<section class="space-y-4">
		<SectionTitle :title="$t('economy.jobs')" :subtitle="$t('economy.jobsHint')" />
		<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
			<div
				v-for="job in economy.jobs"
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
						@click="act(() => selectJob(guildId, job.id), $t('economy.switched', { job: jobName(job) }))"
					>
						{{ $t("economy.work") }}
					</Button>
					<template v-else>
						<p v-if="lockReason(job)" class="text-sm text-destructive-foreground">{{ lockReason(job) }}</p>
						<Button size="sm" :disabled="busy || Boolean(lockReason(job))" @click="askLearn(job)">
							{{ $t("economy.learn") }}
						</Button>
					</template>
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
