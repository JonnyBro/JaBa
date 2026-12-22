import { useStorage } from "@vueuse/core";
import { computed } from "vue";

const now = new Date();

// December 1 - January 14, so it lasts until the Old New Year
const isSeason = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 14);

const enabled = useStorage("jaba-winter", true);

export const useWinter = () => ({ isSeason, enabled, active: computed(() => isSeason && enabled.value) });
