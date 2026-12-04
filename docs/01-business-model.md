# 01 · Use case and business model: a South Florida cleaning marketplace

> Researched December 2026. Prices come from public web pages, and many of those are pages run by cleaning companies. Treat them as ranges to check, not as quotes. Items marked **[assumption]** are proposals for us to test, not sourced facts.

## 1. The problem CleanConnect solves

South Florida (Miami-Dade, Broward and Palm Beach counties, the "Miami–Fort Lauderdale–West Palm Beach" metro) has three groups of buyers with different needs:

| Segment | Main pain | What they value | How often they buy |
|---|---|---|---|
| **Homeowners and renters** | Finding someone trustworthy, showing up on time, consistent quality | Vetted pros, reviews, easy rebooking, bilingual communication | Weekly, biweekly, monthly, plus one-off deep cleans |
| **Airbnb / short-term-rental (STR) hosts** | Same-day turnovers between check-out and check-in; no-shows cost bookings and reviews | Reliability, speed, photo proof, linen/restock checklists, calendar sync | Every guest stay (can be several per week) |
| **Property managers** (rentals, condos, HOAs, small offices) | Move-in/move-out cleans across many units, invoicing, accountability | Volume pricing, one invoice, service-level guarantees, multi-property dashboard | Many units each month |

The supply side is **independent cleaners and small cleaning companies**. They want steady bookings, guaranteed payment, sensible fees and schedules that don't waste drive time.

**Market signals**
- The BLS (May 2023 OEWS) counts **18,100 "Maids and Housekeeping Cleaners"** in the Miami–Fort Lauderdale–West Palm Beach metro, with a median wage of **$15.01/hr**. The location quotient of 1.21 means more of these jobs than the national average. Another **38,840 "Janitors and Cleaners"** work there at a $14.14 median. ([BLS OEWS May 2023, metro 33100](https://www.bls.gov/oes/2023/may/oes_33100.htm)) Newer figures may exist, so check the latest OEWS release before using these in a pitch.
- Hosts on Airbnb, VRBO and other platforms create repeat, time-sensitive turnover demand. That's the most "marketplace-shaped" demand, because each booking creates a cleaning job with a deadline.
- South Florida has a large Spanish-speaking population, among both customers and cleaners. **English and Spanish (and ideally Haitian Creole/Portuguese) in the UI is a competitive feature, not an extra.** [assumption, strongly supported locally]
- Seasonality: snowbird season (roughly November to April) raises demand from seasonal residents and STRs. Hurricane season (June to November) creates storm-prep and post-storm cleanup demand. [assumption]

## 2. Service catalog (MVP)

| Service | Description | Pricing basis |
|---|---|---|
| Standard / recurring clean | Kitchen, bathrooms, dusting, floors | Flat price by bedrooms/bathrooms; discount for weekly/biweekly |
| Deep clean | Inside appliances, baseboards, detailed bathrooms | Flat price by size, about 1.3–1.6× standard |
| Move-in / move-out | Empty unit, inside cabinets/appliances | Flat price by size, about 1.5–2× standard |
| **STR turnover** | Clean, change linens, restock, photo checklist, damage report | Flat price per turnover by unit size; same-day surcharge |
| Post-construction / renovation | Dust and debris removal | Quote-based (Phase 2) |
| Add-ons | Oven, fridge, windows, laundry, balcony, pet hair | Fixed add-on prices |

## 3. Local price benchmarks

| Source | What it says | Notes |
|---|---|---|
| [cleaningcostcalculators.com – Miami metro](https://cleaningcostcalculators.com/cost/florida/miami-fort-lauderdale-west-palm-beach/) | Standard 2-bedroom clean **$84–$134** (midpoint $104) | Modeled from BLS wages; likely a floor |
| [Care.com – Fort Lauderdale](https://www.care.com/cost/house-cleaning/fort-lauderdale-fl) | Average starting rate **≈ $21.84/hr** (Dec 2026) | Individual cleaners, not companies |
| [Housekeeper.com – Florida](https://housekeeper.com/cost/usa/fl) | Median **$20/hr**; most charge **$15–$45/hr** | Self-reported rates from independents |
| [LeadDuo pricing guide 2026](https://www.leadduo.io/en/blog/house-cleaning-pricing-guide-2026) | Miami 3-bed standard **$180–$250**, deep **$270–$380**, **$45–$75/hr** | Company (insured) pricing |
| [Sparkle Squad – Miami](https://www.thesparklesquadco.com/house-cleaning-cost-miami) | From **$179** standard, **$229** deep, **$279** move-out | One company's published prices |
| [HelloCleaners – Florida](https://hellocleaners.us/learn/house-cleaning-services-prices-in-florida) | From $160 regular, $200 deep, $190 move-out, **$90 vacation-rental turnover**; 3-bed deep $280–$420 | Statewide |
| [CleanMyMess – Miami Airbnb](https://cleanmymess.miami/blog/airbnb-cleaning-miami-cost/) | **$100–$175** per turnover for a 2-bedroom; ~$100–$250 across listing sizes | STR-specific |
| [Florida Cleaning Direct – Airbnb](https://floridacleaningdirect.site/blog/airbnb-cleaning-cost/) | **$90** (1-bed condo) to **$400+** (6-bed resort home) per turnover | STR-specific |
| [Kwickturn – Airbnb fees 2026](https://www.kwickturn.com/post/skyrocketing-airbnb-cleaning-fees-2026) | Fees charged to guests run **$83 (studio) – $210 (3-bed)** | What hosts charge guests, not what they pay cleaners |

**What this means for launch pricing [assumption]:** independent cleaners charge about $20–$45/hr, while insured companies charge about $45–$75/hr. A marketplace with vetted independents can price between the two. For example:

| Home size | Standard | Deep | Move-out | STR turnover |
|---|---|---|---|---|
| Studio / 1 bed | $110 | $170 | $190 | $85–$110 |
| 2 bed / 2 bath | $145 | $220 | $250 | $110–$150 |
| 3 bed / 2 bath | $185 | $280 | $320 | $140–$190 |
| 4+ bed | quote | quote | quote | $190–$400 |

Recurring discount: weekly −15%, biweekly −10%, monthly −5%. Same-day / under-4-hour STR turnover surcharge: +20–25%.

## 4. How competitors make money

| Model | Example | How it works | Source |
|---|---|---|---|
| **Pay-per-lead** | Thumbtack | Pros pay for leads (inquiries) whether they win the job or not; no commission on the job | [CleanSpace](https://cleanspace.com/resources/cleaners/thumbtack-alternatives-for-cleaners), [Frendex](https://frendexapp.com/thumbtack-vs-taskrabbit) |
| **Customer-side service fee** | TaskRabbit | Taskers keep their full hourly rate. The customer pays a separate *service fee* and *trust & support fee* that vary by market | [Frendex](https://frendexapp.com/thumbtack-vs-taskrabbit), [Brineweb](https://www.brineweb.com/blog/thumbtack-business-model-how-thumbtack-works-and-makes-money) |
| **Platform-set price + commission** | Handy (Angi) | The platform sets fixed prices and keeps a commission; pros have less control over pricing and branding | [Estimatty](https://www.estimatty.com/blog/sites-like-taskrabbit) |
| **Subscription for pros** | Cleaner software apps | Flat monthly fee for tools/access, no lead fees | [CleanSpace](https://cleanspace.com/resources/cleaners/thumbtack-alternatives-for-cleaners) |

The common complaint from pros is paying for leads that don't convert, and from customers it's surprise fees at checkout. CleanConnect can stand out with **clear, all-in pricing**: the price shown is the price paid, and pros see exactly what they earn.

## 5. Proposed CleanConnect revenue model [assumption, to test]

A hybrid with three revenue lines:

1. **Commission (take rate) on each booking**: 15–20% of the cleaning price, deducted from the pro's payout. Fixed-price-plus-commission marketplaces commonly charge in this range. Test 15% at launch to attract supply.
2. **Customer booking fee**: a small flat fee of $3–$5 per booking (or ~5%), shown up front. It covers payments and the "satisfaction guarantee" (free re-clean or partial refund).
3. **Memberships** (recurring revenue, higher retention):

| Plan | Who | Price [assumption] | Includes |
|---|---|---|---|
| **CleanConnect Plus** | Homeowners | $9.99/mo | No booking fees, 5% off recurring cleans, priority scheduling, free re-clean guarantee |
| **Host Pro** | STR hosts | $29/mo per host (or $9/listing) | No booking fees, auto-scheduling from the iCal calendar, photo checklists, same-day priority pool, damage/low-stock reports |
| **Manager** | Property managers | $99+/mo | Multi-property dashboard, monthly invoicing, team accounts, volume pricing |
| **Pro Boost** (supply side) | Cleaners | $0 base; optional $19/mo | Lower commission (e.g., 12%), featured placement, instant payouts |

### Unit economics example (one 2-bed standard clean, $145)

| Line | Amount |
|---|---|
| Customer pays: $145 + $4 booking fee | **$149.00** |
| Card processing (Stripe 2.9% + 30¢) | −$4.62 |
| Pro payout (85% of $145) | −$123.25 |
| Stripe Connect payout fee (0.25% + 25¢ on $123.25) | −$0.56 |
| **Platform gross margin per booking** | **≈ $20.57 (≈ 13.8%)** |

Stripe fees are from [Stripe pricing](https://stripe.com/pricing) and [Stripe Connect pricing](https://stripe.com/connect/pricing) ("you handle pricing" model: 0.25% + 25¢ per payout). Stripe Connect's [marketplace guide](https://docs.stripe.com/connect/marketplace) and [application fees](https://docs.stripe.com/connect/marketplace/tasks/app-fees) describe the destination-charge flow with an `application_fee_amount`, which is exactly the commission model above.

Before scaling, also budget for refunds and re-cleans, the guarantee, customer support, background checks and insurance.

## 6. Trust, safety and compliance (needed for a cleaning marketplace)

- **Vetting:** ID check, background check (e.g., Checkr), references, a short trial clean, proof of insurance for companies. Show "Verified" and "Insured" badges.
- **Florida licensing:** Florida has **no general state business license**. Counties and cities charge a **local business tax receipt** (sometimes called an occupational license) instead. ([Surmado](https://www.surmado.com/learn/start-a-business/florida/licenses-and-permits), [OpenMyFloridaBusiness – Services to Buildings and Dwellings](https://openmyfloridabusiness.gov/business/56/services-to-buildings-and-dwellings/)) CleanConnect needs its own business tax receipt, and pro companies should hold theirs.
- **Worker classification:** treating cleaners as independent contractors (1099) or employees (W-2) carries legal risk. Get advice from a Florida employment attorney before launch. **[open question]**
- **Insurance:** general liability for the platform; occupational accident or a per-job policy for pros. Consider a damage-claim process with photo evidence.
- **Payments:** hold funds through Stripe Connect and release the payout after the job is marked complete (and photos are uploaded for STR).
- **Privacy:** store entry codes and lockbox info encrypted and only show them to the assigned pro within a time window. Supabase Row Level Security enforces "only the assigned pro sees this booking" (see `03-architecture.md`).

## 7. Core user flows for the MVP

1. **Customer:** enter ZIP and home size → choose service and add-ons → see an all-in price → pick date/time → pay (card saved) → get confirmation and reminders → rate and tip → rebook.
2. **Host:** connect the listing's iCal URL → CleanConnect creates a turnover job after each checkout → auto-assign a preferred pro → photo checklist arrives → host approves.
3. **Pro:** apply → get verified → set service area (ZIPs), availability and services → accept jobs → check in and out with a GPS/time stamp → upload photos → get paid.
4. **Admin:** approve pros, handle disputes, issue refunds, view metrics (GMV, take rate, repeat rate, fill rate, no-show rate).

## 8. KPIs to track from day one

GMV, net revenue (take rate), bookings per week, **fill rate** (share of requests matched within X hours), **no-show/late rate**, repeat booking rate at 30/90 days, membership conversion, pro retention, average rating, refund rate, customer acquisition cost by channel (Instagram, TikTok, Facebook, Google, Airbnb host groups).

## 9. Go-to-market ideas (South Florida)

- Start with **one dense area** (e.g., Fort Lauderdale + Wilton Manors, or Brickell + Downtown Miami) so drive times stay short.
- Supply first: recruit 20–40 vetted pros through Spanish-language Facebook groups, community centers and referrals.
- Hosts: partner with local STR property managers and Airbnb host meetups, and offer the first turnover at a discount.
- Content in English and Spanish on Instagram, TikTok and Facebook; before/after reels; referral credits for both sides.
- Google Business Profile, plus local SEO landing pages per city ("house cleaning Boca Raton", "Airbnb cleaning Miami Beach").
