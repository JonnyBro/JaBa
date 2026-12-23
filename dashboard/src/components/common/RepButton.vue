<script setup lang="ts">
import { giveRep } from "@/api";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/composables/useAuth";
import { formatRelative } from "@/lib/format";
import { getErrorMessage } from "@/plugins/axios";
import { ThumbsUp } from "@lucide/vue";
import { useMutation, useQueryClient } from "@tanstack/vue-query";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const props = defineProps<{ userId: string; name: string }>();

const { t } = useI18n();
const { me } = useAuth();
const queryClient = useQueryClient();

const give = useMutation({
	mutationFn: () => giveRep(props.userId),
	onSuccess: ({ given, until }) => {
		if (!given) return void toast.error(t("leaderboard.repCooldown", { time: formatRelative(until) }));

		toast.success(t("leaderboard.repGiven", { name: props.name }));
		void queryClient.invalidateQueries({ queryKey: ["leaderboard", "rep"] });
	},
	onError: error => toast.error(getErrorMessage(error)),
});
</script>

<template>
	<!-- Your own row keeps the space, so the numbers stay in line -->
	<Button
		v-if="me"
		variant="ghost"
		size="icon-sm"
		:class="me.id === userId && 'invisible'"
		:disabled="give.isPending.value || me.id === userId"
		:title="$t('leaderboard.giveRep')"
		:aria-label="$t('leaderboard.giveRep')"
		@click="give.mutate()"
	>
		<ThumbsUp />
	</Button>
</template>
