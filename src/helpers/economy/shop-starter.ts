import { getLocale } from "@/helpers/functions.js";
import { getShopItems, MAX_SHOP_ITEMS } from "@/helpers/economy/shop.js";
import ShopItemModel, { IShopItemSchema } from "@/models/ShopItemModel.js";
import useClient from "@/utils/use-client.js";

const HOUR = 60 * 60 * 1000;

type StarterItem = Pick<IShopItemSchema, "emoji" | "type" | "price"> &
	Partial<Pick<IShopItemSchema, "duration" | "effect" | "stock" | "perUserLimit">>;

/** Names and descriptions are in economy/shop:STARTER */
const STARTER_ITEMS: Record<string, StarterItem> = {
	shield: {
		emoji: "👮",
		type: "consumable",
		price: 750,
		effect: "robShield",
		duration: 24 * HOUR,
		perUserLimit: 3,
	},
	// Pays off starting from the barista job, see JOBS
	coffee: {
		emoji: "⚡",
		type: "consumable",
		price: 1000,
		effect: "workBoost",
		duration: 4 * HOUR,
		perUserLimit: 3,
	},
	duck: { emoji: "🦆", type: "item", price: 1000 },
	cactus: { emoji: "🌵", type: "item", price: 3000 },
	guitar: { emoji: "🎸", type: "item", price: 10_000 },
	statue: { emoji: "🗿", type: "item", price: 25_000 },
	crown: { emoji: "👑", type: "item", price: 75_000 },
	diamond: { emoji: "💎", type: "item", price: 250_000, stock: 1 },
};

/** Skips items the shop already has by name in any language, returns how many were added */
export const addStarterItems = async (guildId: string) => {
	const { i18n } = useClient();
	const [lng, items] = await Promise.all([getLocale(guildId), getShopItems(guildId)]);
	const existing = new Set(items.map(item => item.name));

	const missing = Object.entries(STARTER_ITEMS).filter(
		([id]) =>
			!i18n.SupportedLanguages.some(language =>
				existing.has(i18n.translate(`economy/shop:STARTER:${id}:NAME`, { lng: language })),
			),
	);
	if (items.length + missing.length > MAX_SHOP_ITEMS) return "FULL" as const;

	const now = Date.now();
	await ShopItemModel.insertMany(
		missing.map(([id, item], i) => ({
			...item,
			guildId,
			name: i18n.translate(`economy/shop:STARTER:${id}:NAME`, { lng }),
			description: i18n.translate(`economy/shop:STARTER:${id}:DESCRIPTION`, { lng }),
			// The shop is sorted by this, equal dates would shuffle the items
			createdAt: new Date(now + i),
		})),
	);

	return missing.length;
};
