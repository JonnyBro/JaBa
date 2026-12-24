import { watchEffect } from "vue";

/** For pages whose title depends on loaded data, their routes have `meta.ownTitle`. Nothing changes while `parts` is null */
export const usePageTitle = (parts: () => string[] | null) =>
	watchEffect(() => {
		const list = parts();
		if (list) document.title = `${list.join(" - ")} | JaBa`;
	});
