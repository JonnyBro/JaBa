import { getGuildEconomy } from "@/api";
import type { GuildEconomy } from "@/api/types";
import { formatNumber } from "@/lib/format";
import { react } from "@/lib/gingerbread-events";
import { getErrorMessage } from "@/plugins/axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

type Action = { run: () => Promise<GuildEconomy>; done: string };
type Offer = Action & { title: string; description: string; confirm: string };

const economyKey = (guildId: string) => ["guild", guildId, "economy"];

export const useGuildEconomy = (guildId: string) => {
	const query = useQuery({
		queryKey: economyKey(guildId),
		queryFn: () => getGuildEconomy(guildId),
		refetchInterval: 60_000,
	});

	const dailyAt = () => query.data.value?.commands.find(({ name }) => name === "daily")?.readyAt;
	watch(dailyAt, (next, last) => {
		if (next && last !== undefined && next > last) react("joy");
	});

	return query;
};

/** Runs actions that answer with the whole economy, `ask` opens a confirmation first */
export const useEconomyAction = (guildId: string, onDone?: () => void) => {
	const queryClient = useQueryClient();
	const offer = ref<Offer | null>(null);
	const offerOpen = ref(false);

	const action = useMutation({
		mutationFn: ({ run }: Action) => run(),
		onSuccess: async (result, { done }) => {
			toast.success(done);
			offerOpen.value = false;
			onDone?.();

			// A background refetch that started earlier would bring the old numbers back
			await queryClient.cancelQueries({ queryKey: economyKey(guildId) });
			queryClient.setQueryData(economyKey(guildId), result);
			void queryClient.invalidateQueries({ queryKey: ["guild", guildId, "me"] });
			void queryClient.invalidateQueries({ queryKey: ["guild", guildId, "leaderboard"] });
		},
		onError: error => {
			toast.error(getErrorMessage(error));
			void queryClient.invalidateQueries({ queryKey: economyKey(guildId) });
		},
	});

	return {
		busy: computed(() => action.isPending.value),
		act: (run: Action["run"], done: string) => action.mutate({ run, done }),
		offer,
		offerOpen,
		ask: (value: Offer) => {
			offer.value = value;
			offerOpen.value = true;
		},
		acceptOffer: () => offer.value && action.mutate(offer.value),
	};
};

/** Why something can't be bought yet */
export const useLockReason = (economy: () => GuildEconomy) => {
	const { t } = useI18n();

	return ({ price, level }: { price: number; level: number }) => {
		const { money, level: current } = economy();
		if (current < level) return t("economy.needLevel", { n: level });
		if (money < price) return t("economy.needCredits", { n: formatNumber(price - money) });

		return null;
	};
};
