<script setup lang="ts">
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import { Button } from "@/components/ui/button";
import { LoaderCircle, Save } from "@lucide/vue";
import { useEventListener } from "@vueuse/core";
import { onBeforeUnmount, ref, watch } from "vue";
import { useRouter } from "vue-router";

const props = defineProps<{ dirty: boolean; saving: boolean }>();
defineEmits<{ reset: [] }>();

const router = useRouter();

const leaveOpen = ref(false);
let answer: ((leave: boolean) => void) | null = null;

const reply = (leave: boolean) => {
	answer?.(leave);
	answer = null;
	leaveOpen.value = false;
};

watch(leaveOpen, open => {
	if (!open) reply(false);
});

const removeGuard = router.beforeEach((to, from) => {
	if (!props.dirty || to.path === from.path) return true;

	answer?.(false);
	leaveOpen.value = true;
	return new Promise<boolean>(resolve => (answer = resolve));
});

onBeforeUnmount(() => {
	removeGuard();
	reply(false);
});

useEventListener(window, "beforeunload", event => {
	if (props.dirty) event.preventDefault();
});
</script>

<template>
	<div
		class="-mx-2 flex flex-wrap items-center justify-end gap-2 rounded-md border p-2"
		:class="dirty ? 'sticky bottom-4 z-10 border-hl bg-card shadow-lg' : 'border-transparent'"
	>
		<p v-if="dirty" class="mr-auto pl-1 text-sm" role="status">{{ $t("common.unsaved") }}</p>
		<slot />
		<Button type="button" variant="ghost" :disabled="!dirty || saving" @click="$emit('reset')">
			{{ $t("common.cancel") }}
		</Button>
		<Button type="submit" :disabled="!dirty || saving">
			<LoaderCircle v-if="saving" class="animate-spin" />
			<Save v-else />
			{{ $t("common.save") }}
		</Button>

		<ConfirmDialog
			v-model:open="leaveOpen"
			:title="$t('common.leaveTitle')"
			:description="$t('common.leaveHint')"
			:confirm-text="$t('common.leave')"
			@confirm="reply(true)"
		/>
	</div>
</template>
