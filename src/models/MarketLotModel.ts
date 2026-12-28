import { model, Schema, Types } from "mongoose";

export interface IMarketLotSchema {
	_id: Types.ObjectId;
	guildId: string;
	sellerId: string;
	/** "fish:pike" or "item:<id of the shop item>" */
	goods: string;
	quantity: number;
	auction: boolean;
	/** For the whole lot, auctions start from it */
	price: number;
	/** The credits of the highest bidder are already taken */
	bid: number;
	bidderId: string | null;
	endsAt: Date;
}

const marketLotSchema = new Schema<IMarketLotSchema>({
	guildId: { type: String, required: true },
	sellerId: { type: String, required: true },
	goods: { type: String, required: true },
	quantity: { type: Number, required: true, min: 1 },
	auction: { type: Boolean, required: true },
	price: { type: Number, required: true, min: 1 },
	bid: { type: Number, default: 0 },
	bidderId: { type: String, default: null },
	endsAt: { type: Date, required: true },
});

marketLotSchema.index({ guildId: 1, endsAt: 1 });
marketLotSchema.index({ endsAt: 1 });

export default model<IMarketLotSchema>("MarketLot", marketLotSchema);
