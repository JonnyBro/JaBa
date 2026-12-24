<script setup lang="ts">
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import { useEventListener } from "@vueuse/core";
import { onBeforeUnmount, ref, watch } from "vue";
import { useRouter } from "vue-router";

/** Asks before leaving the page while there is something to lose */
const props = defineProps<{ dirty: boolean }>();

const router = useRouter();

const open = ref(false);
let answer: ((leave: boolean) => void) | null = null;

const reply = (leave: boolean) => {
	answer?.(leave);
	answer = null;
	open.value = false;
};

watch(open, isOpen => {
	if (!isOpen) reply(false);
});

/** For things that close without changing the page */
const ask = () => {
	if (!props.dirty) return Promise.resolve(true);

	answer?.(false);
	open.value = true;
	return new Promise<boolean>(resolve => (answer = resolve));
};

const removeGuard = router.beforeEach((to, from) => to.path === from.path || ask());

onBeforeUnmount(() => {
	removeGuard();
	reply(false);
});

useEventListener(window, "beforeunload", event => {
	if (props.dirty) event.preventDefault();
});

defineExpose({ ask });
</script>

<template>
	<ConfirmDialog
		v-model:open="open"
		:title="$t('common.leaveTitle')"
		:description="$t('common.leaveHint')"
		:confirm-text="$t('common.leave')"
		@confirm="reply(true)"
	/>
</template>
