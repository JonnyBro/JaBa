<script setup lang="ts">
import { createGoal, getGoalRoles } from "@/api";
import type { GuildDetails } from "@/api/types";
import ChannelSelect from "@/components/server/ChannelSelect.vue";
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
import { useEconomyAction } from "@/composables/useEconomy";
import { LoaderCircle } from "@lucide/vue";
import { useQuery } from "@tanstack/vue-query";
import { computed, reactive, watch } from "vue";
import { useI18n } from "vue-i18n";

// reka-ui selects can't hold an empty value
const NONE = "none";
// Vue turns number inputs into numbers, but an emptied one gives back ""
const EMPTY = {
	title: "",
	target: 10_000 as number | "",
	channelId: null as string | null,
	days: "" as number | "",
	share: "" as number | "",
	percent: "" as number | "",
	rewardDays: 7 as number | "",
	roleId: NONE,
	text: "",
};

const props = defineProps<{ guild: GuildDetails }>();
const open = defineModel<boolean>("open", { required: true });

const { t } = useI18n();
const { busy, act } = useEconomyAction(props.guild.id, () => (open.value = false));

const roles = useQuery({
	queryKey: ["guild", props.guild.id, "goal-roles"],
	queryFn: () => getGoalRoles(props.guild.id),
	enabled: open,
});

const form = reactive({ ...EMPTY });
watch(open, isOpen => isOpen && Object.assign(form, EMPTY));

const hasReward = computed(() => Boolean(form.percent || form.roleId !== NONE || form.text.trim()));
const canCreate = computed(() => Boolean(form.title.trim() && form.channelId && form.target && hasReward.value));

const submit = () => {
	if (busy.value || !canCreate.value) return;

	act(
		() =>
			createGoal(props.guild.id, {
				title: form.title,
				target: Number(form.target),
				channelId: form.channelId!,
				days: Number(form.days) || null,
				share: Number(form.share) || 100,
				percent: Number(form.percent) || 0,
				rewardDays: Number(form.rewardDays) || 1,
				roleId: form.roleId === NONE ? null : form.roleId,
				text: form.text,
			}),
		t("economy.goal.createdToast"),
	);
};
</script>

<template>
	<Dialog v-model:open="open">
		<DialogContent class="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
			<DialogHeader>
				<DialogTitle>{{ $t("economy.goal.createTitle") }}</DialogTitle>
				<DialogDescription>{{ $t("economy.goal.createHint") }}</DialogDescription>
			</DialogHeader>

			<form class="grid grid-cols-1 gap-4 sm:grid-cols-2" @submit.prevent="submit">
				<div class="space-y-2 sm:col-span-2">
					<Label for="goal-title">{{ $t("economy.goal.form.title") }}</Label>
					<Input
						id="goal-title"
						v-model="form.title"
						maxlength="100"
						:placeholder="$t('economy.goal.form.titlePlaceholder')"
					/>
				</div>
				<div class="space-y-2">
					<Label for="goal-target">{{ $t("economy.goal.form.target") }}</Label>
					<Input id="goal-target" v-model="form.target" type="number" min="100" max="1000000000" step="1" />
				</div>
				<div class="space-y-2">
					<Label for="goal-new-channel">{{ $t("economy.goal.channel") }}</Label>
					<ChannelSelect id="goal-new-channel" v-model="form.channelId" :channels="guild.channels" />
				</div>
				<div class="space-y-2">
					<Label for="goal-days">{{ $t("economy.goal.form.days") }}</Label>
					<Input
						id="goal-days"
						v-model="form.days"
						type="number"
						min="1"
						max="365"
						step="1"
						:placeholder="$t('economy.goal.form.noDays')"
					/>
				</div>
				<div class="space-y-2">
					<Label for="goal-share">{{ $t("economy.goal.form.share") }}</Label>
					<Input
						id="goal-share"
						v-model="form.share"
						type="number"
						min="1"
						max="100"
						step="1"
						:placeholder="$t('economy.goal.form.noShare')"
					/>
				</div>

				<div class="sm:col-span-2">
					<h3 class="hud-title text-lg">{{ $t("economy.goal.reward") }}</h3>
					<p class="text-sm text-muted-foreground">{{ $t("economy.goal.form.rewardHint") }}</p>
				</div>
				<div class="space-y-2">
					<Label for="goal-percent">{{ $t("economy.goal.form.percent") }}</Label>
					<Input
						id="goal-percent"
						v-model="form.percent"
						type="number"
						min="1"
						max="200"
						step="1"
						:placeholder="$t('economy.goal.form.noPercent')"
					/>
				</div>
				<div v-if="form.percent" class="space-y-2">
					<Label for="goal-reward-days">{{ $t("economy.goal.form.rewardDays") }}</Label>
					<Input
						id="goal-reward-days"
						v-model="form.rewardDays"
						type="number"
						min="1"
						max="30"
						step="1"
						required
					/>
				</div>
				<div class="space-y-2 sm:col-span-2">
					<Label for="goal-role">{{ $t("economy.goal.form.role") }}</Label>
					<Select v-model="form.roleId">
						<SelectTrigger id="goal-role" class="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem :value="NONE">{{ $t("economy.goal.form.noRole") }}</SelectItem>
							<SelectItem v-for="role in roles.data.value" :key="role.id" :value="role.id">
								<span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: role.color }" />
								<span class="truncate">{{ role.name }}</span>
							</SelectItem>
						</SelectContent>
					</Select>
					<p class="text-xs text-muted-foreground">{{ $t("economy.goal.form.roleHint") }}</p>
				</div>
				<div class="space-y-2 sm:col-span-2">
					<Label for="goal-text">{{ $t("economy.goal.form.text") }}</Label>
					<Input
						id="goal-text"
						v-model="form.text"
						maxlength="300"
						:placeholder="$t('economy.goal.form.textPlaceholder')"
					/>
				</div>

				<DialogFooter class="sm:col-span-2">
					<Button type="submit" :disabled="busy || !canCreate">
						<LoaderCircle v-if="busy" class="animate-spin" />
						{{ $t("economy.goal.create") }}
					</Button>
				</DialogFooter>
			</form>
		</DialogContent>
	</Dialog>
</template>
