import { findSecret } from "@/api";
import { useAuth } from "@/composables/useAuth";
import { onUnlock, type Secret } from "@/lib/gingerbread-events";
import { useQueryClient } from "@tanstack/vue-query";
import { useStorage } from "@vueuse/core";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

/** Saves the hidden achievements to the account, guests don't get them */
export const useSecrets = () => {
	const { t } = useI18n();
	const { me } = useAuth();
	const queryClient = useQueryClient();
	/** By user, so the bot isn't asked about the same one again */
	const known = useStorage<Record<string, string[]>>("jaba-secrets", {});

	/** Some events repeat every frame, so a failed request isn't sent again until the page is reloaded */
	const asked = new Set<string>();

	const save = async (secret: Secret) => {
		const userId = me.value?.id;
		if (!userId || asked.has(secret) || known.value[userId]?.includes(secret)) return;
		asked.add(secret);

		const result = await findSecret(secret).catch(() => null);
		if (result) known.value[userId] = [...(known.value[userId] ?? []), secret];
		if (!result?.isNew) return;

		toast.success(t("secrets.found", { name: t(`secrets.names.${secret}`) }), {
			description: t(`secrets.descriptions.${secret}`),
		});
		void queryClient.invalidateQueries({ queryKey: ["profile"] });
	};

	onUnlock(secret => void save(secret));
};
