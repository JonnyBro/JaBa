<script setup lang="ts">
import { getTickets, sendTicketPanel, updateTicketSettings } from "@/api";
import type { GuildDetails, TicketSettings } from "@/api/types";
import ErrorState from "@/components/common/ErrorState.vue";
import FormActions from "@/components/common/FormActions.vue";
import LeaveGuard from "@/components/common/LeaveGuard.vue";
import ChannelSelect from "@/components/server/ChannelSelect.vue";
import MentionTextarea from "@/components/server/MentionTextarea.vue";
import MessagePreview from "@/components/server/MessagePreview.vue";
import TicketList from "@/components/server/TicketList.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getErrorMessage } from "@/plugins/axios";
import { Skeleton } from "@/components/ui/skeleton";
import { LoaderCircle, Send, X } from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const MAX_SUPPORT_ROLES = 5;

const props = defineProps<{ guild: GuildDetails }>();

const { t } = useI18n();
const queryClient = useQueryClient();

const tickets = useQuery({
	queryKey: ["guild", props.guild.id, "tickets"],
	queryFn: () => getTickets(props.guild.id),
});

const settings = reactive<TicketSettings>({ supportRoles: [], logChannel: null, transcriptDm: false });

const reset = (saved: TicketSettings) => {
	settings.supportRoles = [...saved.supportRoles];
	settings.logChannel = saved.logChannel;
	settings.transcriptDm = saved.transcriptDm;
};

watch(
	() => tickets.data.value?.settings,
	saved => saved && reset(saved),
	{ immediate: true },
);

const isDirty = computed(
	() => !!tickets.data.value && JSON.stringify(settings) !== JSON.stringify(tickets.data.value.settings),
);

const roles = computed(() => tickets.data.value?.roles ?? []);
const supportRoles = computed(() => roles.value.filter(role => settings.supportRoles.includes(role.id)));
const freeRoles = computed(() => roles.value.filter(role => !settings.supportRoles.includes(role.id)));

const roleToAdd = ref("");
watch(roleToAdd, id => {
	if (!id) return;

	settings.supportRoles.push(id);
	roleToAdd.value = "";
});

const removeRole = (id: string) => {
	settings.supportRoles = settings.supportRoles.filter(roleId => roleId !== id);
};

const save = useMutation({
	mutationFn: () => updateTicketSettings(props.guild.id, settings),
	onSuccess: async () => {
		toast.success(t("tickets.saved"));
		await queryClient.invalidateQueries({ queryKey: ["guild", props.guild.id, "tickets"] });
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const channelId = ref<string | null>(null);
const text = ref("");
const label = ref("");
const emoji = ref("");

const panel = computed(() => JSON.stringify([text.value.trim(), label.value.trim(), emoji.value.trim()]));
const sentPanel = ref(panel.value);

const canSend = computed(() => Boolean(channelId.value && text.value.trim() && label.value.trim()));

const send = useMutation({
	mutationFn: () =>
		sendTicketPanel(props.guild.id, {
			channelId: channelId.value!,
			text: text.value,
			label: label.value,
			emoji: emoji.value || undefined,
		}),
	onSuccess: ({ url }) => {
		sentPanel.value = panel.value;
		toast.success(t("tickets.sent"), { action: { label: t("common.open"), onClick: () => window.open(url) } });
	},
	onError: error => toast.error(getErrorMessage(error)),
});
</script>

<template>
	<div class="space-y-6">
		<TicketList :guild-id="guild.id" />

		<ErrorState v-if="tickets.isError.value" :error="tickets.error.value" @retry="tickets.refetch()" />
		<Skeleton v-else-if="tickets.isPending.value" class="h-48" />
		<form v-else-if="tickets.data.value" class="hud-panel space-y-4 p-4" @submit.prevent="save.mutate()">
			<h2 class="hud-title text-lg">{{ $t("tickets.settingsTitle") }}</h2>

			<div class="space-y-2">
				<Label>{{ $t("tickets.supportRoles") }}</Label>
				<p class="text-sm text-muted-foreground">
					{{ $t("tickets.supportRolesHint", { max: MAX_SUPPORT_ROLES }) }}
				</p>
				<div v-if="supportRoles.length" class="flex flex-wrap gap-2">
					<span
						v-for="role in supportRoles"
						:key="role.id"
						class="inline-flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1 text-sm"
					>
						<span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: role.color }" />
						<span class="truncate">{{ role.name }}</span>
						<button
							type="button"
							class="text-muted-foreground hover:text-foreground"
							:aria-label="$t('common.delete')"
							@click="removeRole(role.id)"
						>
							<X class="size-3.5" />
						</button>
					</span>
				</div>
				<div class="max-w-sm">
					<Select v-model="roleToAdd" :disabled="settings.supportRoles.length >= MAX_SUPPORT_ROLES">
						<SelectTrigger class="w-full" :aria-label="$t('tickets.addRole')">
							<SelectValue :placeholder="$t('tickets.addRole')" />
						</SelectTrigger>
						<SelectContent>
							<SelectItem v-for="role in freeRoles" :key="role.id" :value="role.id">
								<span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: role.color }" />
								<span class="truncate">{{ role.name }}</span>
							</SelectItem>
						</SelectContent>
					</Select>
				</div>
			</div>

			<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div class="space-y-2">
					<Label for="ticket-log">{{ $t("tickets.logChannel") }}</Label>
					<ChannelSelect id="ticket-log" v-model="settings.logChannel" :channels="guild.channels" nullable />
					<p class="text-xs text-muted-foreground">{{ $t("tickets.logChannelHint") }}</p>
				</div>
				<Label class="flex items-center gap-2 font-normal sm:self-center">
					<input v-model="settings.transcriptDm" type="checkbox" class="accent-hl" />
					{{ $t("tickets.transcriptDm") }}
				</Label>
			</div>

			<FormActions :dirty="isDirty" :saving="save.isPending.value" @reset="reset(tickets.data.value.settings)" />
		</form>

		<div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
			<form class="hud-panel space-y-4 p-4" @submit.prevent="send.mutate()">
				<!-- The settings above ask on their own, one question is enough -->
				<LeaveGuard :dirty="!isDirty && panel !== sentPanel" />
				<p class="text-muted-foreground">{{ $t("tickets.intro") }}</p>

				<div class="space-y-2">
					<Label for="ticket-channel">{{ $t("tickets.channel") }}</Label>
					<ChannelSelect id="ticket-channel" v-model="channelId" :channels="guild.channels" />
				</div>

				<div class="space-y-2">
					<Label for="ticket-text">{{ $t("tickets.text") }}</Label>
					<MentionTextarea
						id="ticket-text"
						v-model="text"
						:guild="guild"
						rows="6"
						maxlength="4000"
						:placeholder="$t('tickets.textPlaceholder')"
					/>
				</div>

				<div class="grid grid-cols-[1fr_6rem] gap-3">
					<div class="space-y-2">
						<Label for="ticket-label">{{ $t("tickets.label") }}</Label>
						<Input
							id="ticket-label"
							v-model="label"
							maxlength="80"
							:placeholder="$t('tickets.labelPlaceholder')"
						/>
					</div>
					<div class="space-y-2">
						<Label for="ticket-emoji">{{ $t("tickets.emoji") }}</Label>
						<Input id="ticket-emoji" v-model="emoji" maxlength="64" placeholder="🎫" />
					</div>
				</div>

				<div class="flex justify-end">
					<Button type="submit" :disabled="!canSend || send.isPending.value">
						<LoaderCircle v-if="send.isPending.value" class="animate-spin" />
						<Send v-else />
						{{ $t("tickets.send") }}
					</Button>
				</div>
			</form>

			<MessagePreview
				:guild="guild"
				:blocks="[{ type: 'text', content: text || $t('tickets.textPlaceholder') }]"
				:color="guild.embedColor"
			>
				<span class="inline-block rounded bg-[rgb(36_128_70)] px-3 py-1.5 text-white">
					{{ emoji }} {{ label || $t("tickets.labelPlaceholder") }}
				</span>
			</MessagePreview>
		</div>
	</div>
</template>
