<script setup lang="ts">
import type { GuildChannel, GuildRole, XpSettings } from "@/api/types";
import ChannelSelect from "@/components/server/ChannelSelect.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trash2, X } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

const MAX_CHANNELS = 50;
const MAX_ROLES = 25;
const NUMBERS = [
	{ field: "min", min: 1, max: 100 },
	{ field: "max", min: 1, max: 100 },
	{ field: "cooldown", min: 0, max: 3600 },
] as const;
const VOICE_NUMBERS = [
	{ field: "amount", max: 100 },
	{ field: "minutes", max: 60 },
] as const;

const props = defineProps<{ channels: GuildChannel[]; roles: GuildRole[] }>();
const xp = defineModel<XpSettings>({ required: true });

const { t } = useI18n();

const channelName = (id: string) => props.channels.find(c => c.id === id)?.name ?? id;
const role = (id: string) => props.roles.find(r => r.id === id);

const freeChannels = computed(() => props.channels.filter(c => !xp.value.ignoredChannels.includes(c.id)));
const freeRoles = computed(() => props.roles.filter(r => !xp.value.multipliers.some(m => m.roleId === r.id)));

// The selects only serve to pick something, they go back to empty right after
const channelToAdd = ref<string | null>(null);
watch(channelToAdd, id => {
	if (!id) return;

	xp.value.ignoredChannels.push(id);
	channelToAdd.value = null;
});

const roleToAdd = ref("");
watch(roleToAdd, roleId => {
	if (!roleId) return;

	xp.value.multipliers.push({ roleId, percent: 150 });
	roleToAdd.value = "";
});

const removeChannel = (id: string) => (xp.value.ignoredChannels = xp.value.ignoredChannels.filter(c => c !== id));
const removeRole = (id: string) => (xp.value.multipliers = xp.value.multipliers.filter(m => m.roleId !== id));
</script>

<template>
	<section class="hud-panel space-y-6 p-4">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div>
				<h2 class="hud-title text-lg">{{ $t("levels.xp.title") }}</h2>
				<p class="text-sm text-muted-foreground">{{ $t("levels.xp.hint") }}</p>
			</div>
			<Label class="flex items-center gap-2 font-normal">
				<input v-model="xp.enabled" type="checkbox" class="accent-hl" />
				{{ $t("levels.xp.enabled") }}
			</Label>
		</div>

		<div class="space-y-6" :class="!xp.enabled && 'opacity-60'">
			<div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
				<div v-for="{ field, min, max } in NUMBERS" :key="field" class="space-y-2">
					<Label :for="`xp-${field}`">{{ $t(`levels.xp.${field}`) }}</Label>
					<Input
						:id="`xp-${field}`"
						v-model="xp[field]"
						type="number"
						step="1"
						:min="field === 'max' ? xp.min || min : min"
						:max="max"
						required
					/>
				</div>
			</div>

			<div class="space-y-3">
				<div>
					<h3 class="font-medium">{{ $t("levels.xp.voice.title") }}</h3>
					<p class="text-sm text-muted-foreground">{{ $t("levels.xp.voice.hint") }}</p>
				</div>
				<Label class="flex items-center gap-2 font-normal">
					<input v-model="xp.voice.enabled" type="checkbox" class="accent-hl" />
					{{ $t("levels.xp.voice.enabled") }}
				</Label>
				<template v-if="xp.voice.enabled">
					<div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
						<div v-for="{ field, max } in VOICE_NUMBERS" :key="field" class="space-y-2">
							<Label :for="`xp-voice-${field}`">{{ $t(`levels.xp.voice.${field}`) }}</Label>
							<Input
								:id="`xp-voice-${field}`"
								v-model="xp.voice[field]"
								type="number"
								step="1"
								min="1"
								:max="max"
								required
							/>
						</div>
					</div>
					<Label class="flex items-center gap-2 font-normal">
						<input v-model="xp.voice.muted" type="checkbox" class="accent-hl" />
						{{ $t("levels.xp.voice.muted") }}
					</Label>
				</template>
			</div>

			<div class="space-y-3">
				<div>
					<h3 class="font-medium">{{ $t("levels.xp.channels") }}</h3>
					<p class="text-sm text-muted-foreground">{{ $t("levels.xp.channelsHint") }}</p>
				</div>
				<div v-if="xp.ignoredChannels.length" class="flex flex-wrap gap-2">
					<span
						v-for="id in xp.ignoredChannels"
						:key="id"
						class="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-sm"
					>
						#{{ channelName(id) }}
						<button
							type="button"
							class="text-muted-foreground hover:text-foreground"
							:aria-label="$t('common.delete')"
							@click="removeChannel(id)"
						>
							<X class="size-3.5" />
						</button>
					</span>
				</div>
				<div class="max-w-sm">
					<ChannelSelect
						v-model="channelToAdd"
						:channels="freeChannels"
						:disabled="xp.ignoredChannels.length >= MAX_CHANNELS"
					/>
				</div>
			</div>

			<div class="space-y-3">
				<div>
					<h3 class="font-medium">{{ $t("levels.xp.roles") }}</h3>
					<p class="text-sm text-muted-foreground">{{ $t("levels.xp.rolesHint") }}</p>
				</div>
				<div v-for="entry in xp.multipliers" :key="entry.roleId" class="flex max-w-lg items-center gap-2">
					<span
						class="size-2.5 shrink-0 rounded-full"
						:style="{ backgroundColor: role(entry.roleId)?.color }"
					/>
					<Label :for="`xp-role-${entry.roleId}`" class="min-w-0 flex-1 font-normal">
						<span class="truncate">{{ role(entry.roleId)?.name ?? entry.roleId }}</span>
					</Label>
					<Input
						:id="`xp-role-${entry.roleId}`"
						v-model="entry.percent"
						type="number"
						min="0"
						max="1000"
						step="1"
						required
						class="w-24"
					/>
					<span class="text-sm text-muted-foreground">%</span>
					<Button
						type="button"
						variant="ghost"
						size="icon"
						:aria-label="$t('common.delete')"
						@click="removeRole(entry.roleId)"
					>
						<Trash2 />
					</Button>
				</div>
				<div class="max-w-sm">
					<Select v-model="roleToAdd" :disabled="!freeRoles.length || xp.multipliers.length >= MAX_ROLES">
						<SelectTrigger class="w-full" :aria-label="t('levels.xp.addRole')">
							<SelectValue :placeholder="t('levels.xp.addRole')" />
						</SelectTrigger>
						<SelectContent>
							<SelectItem v-for="item in freeRoles" :key="item.id" :value="item.id">
								<span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: item.color }" />
								<span class="truncate">{{ item.name }}</span>
							</SelectItem>
						</SelectContent>
					</Select>
				</div>
			</div>
		</div>
	</section>
</template>
