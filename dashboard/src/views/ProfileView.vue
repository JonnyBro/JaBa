<script setup lang="ts">
import { createRemind, deleteRemind, getProfile } from "@/api";
import type { Remind, RemindRepeat } from "@/api/types";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import StatTile from "@/components/common/StatTile.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import ProfileEditor from "@/components/profile/ProfileEditor.vue";
import SecretList from "@/components/profile/SecretList.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/composables/useAuth";
import { formatDate, formatDateTime, formatNumber, formatRelative } from "@/lib/format";
import { useWinter } from "@/lib/winter";
import { getErrorMessage } from "@/plugins/axios";
import { BellPlus, ChevronRight, ExternalLink, LoaderCircle, Repeat, Trash2 } from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const REPEATS = ["none", "daily", "weekly", "monthly"] as const;

const { t, locale } = useI18n();
const { me } = useAuth();
const { isSeason } = useWinter();
const queryClient = useQueryClient();
const profile = useQuery({ queryKey: ["profile"], queryFn: getProfile });

const refresh = () => queryClient.invalidateQueries({ queryKey: ["profile"] });
const onError = (error: unknown) => toast.error(getErrorMessage(error));

const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (ms: number | null) => {
	if (!ms) return "";
	const date = new Date(ms);
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const remindMessage = ref("");
const remindAt = ref("");
const repeat = ref<(typeof REPEATS)[number]>("none");
const minRemindAt = computed(() => {
	const now = new Date(Date.now() + 60_000);
	return `${toDateInput(now.getTime())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
});

const addRemind = useMutation({
	mutationFn: () =>
		createRemind({
			message: remindMessage.value,
			sendAt: new Date(remindAt.value).getTime(),
			repeat: repeat.value === "none" ? null : (repeat.value satisfies RemindRepeat),
			timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
			language: locale.value,
		}),
	onSuccess: async () => {
		toast.success(t("profile.remindCreated"));
		remindMessage.value = "";
		remindAt.value = "";
		repeat.value = "none";
		await refresh();
	},
	onError,
});

const removeRemind = useMutation({
	mutationFn: (remind: Remind) => deleteRemind(remind),
	onSuccess: refresh,
	onError,
});
</script>

<template>
	<div class="space-y-10">
		<ErrorState v-if="profile.isError.value" :error="profile.error.value" @retry="profile.refetch()" />
		<Skeleton v-else-if="profile.isPending.value || !me" class="h-40" />

		<template v-else-if="profile.data.value">
			<section class="flex flex-col gap-4 sm:flex-row sm:items-stretch">
				<div class="hud-panel hud-edge flex flex-1 items-center gap-4 p-4">
					<UserAvatar :name="me.displayName" :src="me.avatar" class="size-16" />
					<div class="min-w-0">
						<h1 class="truncate font-hud text-3xl">{{ me.displayName }}</h1>
						<p class="truncate text-muted-foreground">{{ me.username }}</p>
					</div>
				</div>
				<StatTile :label="$t('profile.rep')" :value="formatNumber(profile.data.value.rep)" class="sm:w-48" />
				<StatTile
					:label="$t('profile.registered')"
					:value="formatDate(profile.data.value.registeredAt)"
					class="sm:shrink-0"
				/>
			</section>

			<ProfileEditor />

			<section class="space-y-4">
				<SectionTitle :title="$t('profile.reminds')" :subtitle="$t('profile.remindsHint')" />

				<form
					class="hud-panel grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:items-end lg:grid-cols-[1fr_14rem_11rem_auto]"
					@submit.prevent="addRemind.mutate()"
				>
					<div class="space-y-1 sm:col-span-2 lg:col-span-1">
						<Label for="remind-message">{{ $t("profile.remindMessage") }}</Label>
						<Input id="remind-message" v-model="remindMessage" maxlength="1000" />
					</div>
					<div class="space-y-1">
						<Label for="remind-at">{{ $t("profile.remindAt") }}</Label>
						<Input id="remind-at" v-model="remindAt" type="datetime-local" :min="minRemindAt" />
					</div>
					<div class="space-y-1">
						<Label for="remind-repeat">{{ $t("messages.repeat") }}</Label>
						<Select v-model="repeat">
							<SelectTrigger id="remind-repeat" class="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem v-for="option in REPEATS" :key="option" :value="option">
									{{ $t(`messages.repeats.${option}`) }}
								</SelectItem>
							</SelectContent>
						</Select>
					</div>
					<Button
						class="sm:col-span-2 lg:col-span-1"
						type="submit"
						:disabled="!remindMessage.trim() || !remindAt || addRemind.isPending.value"
					>
						<LoaderCircle v-if="addRemind.isPending.value" class="animate-spin" />
						<BellPlus v-else />
						{{ $t("profile.addRemind") }}
					</Button>
				</form>

				<EmptyState v-if="!profile.data.value.reminds.length" :title="$t('profile.noReminds')" />
				<ul v-else class="hud-panel divide-y">
					<li
						v-for="remind in profile.data.value.reminds"
						:key="`${remind.createdAt}-${remind.sendAt}`"
						class="flex items-center gap-3 px-3 py-2"
					>
						<div class="min-w-0 flex-1">
							<p class="wrap-break-word">{{ remind.message }}</p>
							<p class="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
								<span>
									{{ formatDateTime(remind.sendAt * 1000) }} |
									{{ formatRelative(remind.sendAt * 1000) }}
								</span>
								<span v-if="remind.repeat" class="inline-flex items-center gap-1">
									<Repeat class="size-3.5" />
									{{ $t(`messages.repeats.${remind.repeat}`) }}
								</span>
								<a
									v-if="remind.url"
									:href="remind.url"
									target="_blank"
									rel="noopener"
									class="inline-flex items-center gap-1 text-hl hover:underline"
								>
									{{ $t("profile.remindMessageLink") }}
									<ExternalLink class="size-3.5" />
								</a>
							</p>
						</div>
						<Button
							variant="ghost"
							size="icon-sm"
							:aria-label="$t('common.delete')"
							:disabled="removeRemind.isPending.value"
							@click="removeRemind.mutate(remind)"
						>
							<Trash2 />
						</Button>
					</li>
				</ul>
			</section>

			<section class="space-y-4">
				<SectionTitle :title="$t('profile.economy')" :subtitle="$t('profile.economyHint')" />

				<EmptyState v-if="!profile.data.value.servers.length" :title="$t('profile.noEconomy')" />
				<div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
					<RouterLink
						v-for="server in profile.data.value.servers"
						:key="server.id"
						:to="{ name: 'server-profile', params: { id: server.id } }"
						class="hud-panel flex items-center gap-3 p-3 transition-colors hover:border-hl"
					>
						<UserAvatar :name="server.name" :src="server.icon" class="size-10" />
						<div class="min-w-0 flex-1">
							<p class="truncate font-hud">{{ server.name }}</p>
							<p class="text-sm text-muted-foreground">
								{{
									$t("profile.economyLine", {
										credits: formatNumber(server.money + server.bank),
										level: server.level,
									})
								}}
							</p>
						</div>
						<ChevronRight class="size-4 text-muted-foreground" />
					</RouterLink>
				</div>
			</section>

			<SecretList
				v-if="isSeason || profile.data.value.secrets.found.length"
				:secrets="profile.data.value.secrets"
			/>
		</template>
	</div>
</template>
