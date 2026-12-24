import { useStorage } from "@vueuse/core";
import { computed } from "vue";

const now = new Date();

// December 1 - January 14, so it lasts until the Old New Year
const isSeason = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 14);

const enabled = useStorage("jaba-winter", true);
const heavySnow = useStorage("jaba-heavy-snow", false);
const gingerbread = useStorage("jaba-gingerbread", true);

export const useWinter = () => ({
	isSeason,
	enabled,
	heavySnow,
	gingerbread,
	active: computed(() => isSeason && enabled.value),
});
