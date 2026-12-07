// CleanConnect pricing (launch grid from docs/01-business-model.md).
// Shared by the browser and the tests. All money is in cents.

export const BOOKING_FEE_CENTS = 400;

// Base prices by service and bedrooms (1, 2, 3). 4+ bedrooms = custom quote.
export const BASE_PRICES = {
  standard:     { 1: 11000, 2: 14500, 3: 18500 },
  deep:         { 1: 17000, 2: 22000, 3: 28000 },
  move_out:     { 1: 19000, 2: 25000, 3: 32000 },
  str_turnover: { 1: 9500,  2: 13000, 3: 16500 },
};

export const SERVICES = Object.keys(BASE_PRICES);

export const FREQUENCY_DISCOUNTS = { once: 0, monthly: 0.05, biweekly: 0.10, weekly: 0.15 };

export const ADD_ONS = {
  oven: 3500,
  fridge: 3500,
  windows: 4500,
  laundry: 2500,
  balcony: 3000,
  pet_hair: 2500,
};

export const EXTRA_BATH_CENTS = 2000;   // each bathroom beyond 2
export const SAME_DAY_SURCHARGE = 0.25; // same-day booking

/**
 * Returns a price quote, or { customQuote: true } for 4+ bedrooms.
 * @param {{service:string, bedrooms:number, baths?:number, frequency?:string,
 *          addOns?:string[], sameDay?:boolean, member?:boolean}} input
 */
export function quote(input) {
  const { service, bedrooms, baths = 1, frequency = "once", addOns = [], sameDay = false, member = false } = input;
  if (!BASE_PRICES[service]) throw new Error(`Unknown service: ${service}`);
  if (!Number.isInteger(bedrooms) || bedrooms < 1) throw new Error("bedrooms must be a whole number ≥ 1");
  if (!Number.isInteger(baths) || baths < 1) throw new Error("baths must be a whole number ≥ 1");
  if (!(frequency in FREQUENCY_DISCOUNTS)) throw new Error(`Unknown frequency: ${frequency}`);
  if (bedrooms >= 4) return { customQuote: true };

  // Recurring discounts don't apply to one-time services.
  const recurringAllowed = service === "standard";
  const discountRate = recurringAllowed ? FREQUENCY_DISCOUNTS[frequency] : 0;

  const base = BASE_PRICES[service][bedrooms];
  const extraBaths = Math.max(0, baths - 2) * EXTRA_BATH_CENTS;
  const addOnCents = [...new Set(addOns)].reduce((sum, a) => {
    if (!(a in ADD_ONS)) throw new Error(`Unknown add-on: ${a}`);
    return sum + ADD_ONS[a];
  }, 0);

  const beforeDiscount = base + extraBaths + addOnCents;
  const discountCents = Math.round((base + extraBaths) * discountRate);
  const surchargeCents = sameDay ? Math.round((beforeDiscount - discountCents) * SAME_DAY_SURCHARGE) : 0;
  const cleaningCents = beforeDiscount - discountCents + surchargeCents;
  const feeCents = member ? 0 : BOOKING_FEE_CENTS;

  return {
    customQuote: false,
    baseCents: base,
    extraBathsCents: extraBaths,
    addOnCents,
    discountCents,
    surchargeCents,
    cleaningCents,
    feeCents,
    totalCents: cleaningCents + feeCents,
  };
}

/** South Florida ZIPs: Miami-Dade (330–332), Broward (333), Palm Beach (334). */
export function isServiceZip(zip) {
  return /^33[0-4]\d{2}$/.test(String(zip).trim());
}

export function formatUSD(cents, locale = "en-US") {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(cents / 100);
}
