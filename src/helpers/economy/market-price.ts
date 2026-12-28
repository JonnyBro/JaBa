export const MARKET_FEE = 5;
export const MAX_PRICE = 10_000_000;

const BID_STEP = 5;

type Bids = { price: number; bid: number };

/** At least 5% more than the last bid, the first one can be equal to the starting price */
export const minBid = ({ price, bid }: Bids) => (bid ? bid + Math.max(Math.ceil((bid * BID_STEP) / 100), 1) : price);

/** The fee doesn't go to anyone */
export const marketFee = (price: number) => Math.ceil((price * MARKET_FEE) / 100);
