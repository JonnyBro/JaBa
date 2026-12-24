<script setup lang="ts">
import { useMusic } from "@/composables/useMusic";
import { toRef, watchEffect } from "vue";

const props = defineProps<{ guildId: string }>();
const isPlaying = defineModel<boolean>({ required: true });

const { state } = useMusic(toRef(props, "guildId"));

watchEffect(onCleanup => {
	isPlaying.value = !!state.value?.active && !state.value.paused;
	onCleanup(() => (isPlaying.value = false));
});
</script>

<template>
	<span hidden />
</template>
