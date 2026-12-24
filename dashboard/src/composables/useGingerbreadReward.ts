import { catchGingerbread } from "@/api";
import { formatNumber } from "@/lib/format";
import { useQueryClient } from "@tanstack/vue-query";
import { useStorage } from "@vueuse/core";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { toast } from "vue-sonner";

/** The first catch of the day gives a few credits on the server that is open now */
export const useGingerbreadReward = () => {
	const { t } = useI18n();
	const route = useRoute();
	const queryClient = useQueryClient();
	const guildId = computed(() => (typeof route.params.id === "string" ? route.params.id : null));
	/** Day of the last catch by server, so the bot isn't asked every time */
	const caught = useStorage<Record<string, string>>("jaba-gingerbread-caught", {});

	const claim = async () => {
		const id = guildId.value;
		const today = new Date().toDateString();
		if (!id || caught.value[id] === today) return;
		caught.value[id] = today;

		// It's only a game, so an error isn't worth a message
		const result = await catchGingerbread(id).catch(() => null);
		if (!result?.reward) return;

		toast.success(t("gingerbread.reward", { credits: formatNumber(result.reward) }));
		void queryClient.invalidateQueries({ queryKey: ["guild", id, "economy"] });
	};

	return { guildId, claim };
};
