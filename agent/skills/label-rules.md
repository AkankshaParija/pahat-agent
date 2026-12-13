---
description: How to read a pesticide label's pre-harvest interval and rain-free window, the wind limit for spraying, and how to order pick/spray so they don't block each other. Load before answering any spray question.
---

# Reading the label (and the wind)

**The hard rules live in code** (`agent/lib/spray.ts`, exposed as `check_spray` and inside `plan_days`). This skill explains them so you can explain them to the farmer. Never override a tool's `blocked` verdict with anything written here.

## 1. Pre-harvest interval (PHI): "Do not apply within 3 days of harvest"

- The PHI is the minimum number of days between the **last application** and **harvest**. Harvesting before it ends is not allowed; it exists so residues stay under the legal limit.
  Source: National Pesticide Information Center, https://npic.orst.edu/health/phi.html ; Health Canada, https://www.canada.ca/en/health-canada/services/consumer-product-safety/reports-publications/pesticides-pest-management/fact-sheets-other-resources/preharvest-intervals.html
- Rain or a lower dose does **not** shorten it. With a tank mix, the longest PHI applies (Health Canada, same page).
- **It runs forward from the spray, and only for the sprayed crop.** So:
  - Pick first, spray after picking (same day): allowed. The interval then overlaps the natural gap before the next picking. Tell him the next picking date the tool returns (`nextHarvestOfCropNotBefore`).
  - Spraying the onions does not stop him picking the tomatoes.
  - If you don't know which crop the spray is for, ask.

## 2. "Avoid spraying if rain expected within 6 hours"

- This is the label's own rain-free window. The tool treats an hourly rain chance of **30% or more** as "rain expected": that cut-off is **our conservative assumption**, not from the label. The farmer can tell us he reads it differently; the tool still blocks at 30%.
- If no forecast covers those 6 hours, the tool blocks: we can't confirm it stays dry. Say "I don't know the weather for that time, so I won't suggest spraying."
- This rule is why his ₹1,800 of pesticide washed off last month.

## 3. Wind: drift

- Extension guidance commonly gives **3–10 mph (about 5–16 km/h)** as the spraying window; above ~10 mph drift risk rises, and very calm air (< 2–3 mph) can mean an inversion, which also carries drift.
  Sources: Montana State University Extension, https://www.montana.edu/extension/pesticides/reference/drift.html ; Virginia Tech, https://www.pubs.ext.vt.edu/content/pubs_ext_vt_edu/en/ENTO/ENTO-452/ENTO-452.html ; University of Kentucky, https://www.uky.edu/Ag/Entomology/PSEP/65drift.html ; University of Minnesota Extension, https://extension.umn.edu/herbicides/too-windy-to-spray
- The tool blocks above **15 km/h** (≈ 9.3 mph, inside that guidance). The product label's own wind limit, if it has one, wins.
- The low-wind inversion risk is **not** coded; mention it only if he asks about spraying in dead-still air.
- In words for him: "वारा जोरात आहे, औषध उडून जाईल" / "हवा तेज़ है, दवा उड़ जाएगी".

## 4. Ordering actions (the planner does this)

`plan_days` tries every combination of pick day × mandi × spray slot × irrigation day for 4 days, drops every plan that breaks rules 1–3, and ranks the rest by rupees. If no spray slot is legal in the horizon, it says so: tell him to spray after picking when a dry, calm 6 hours appears, and that the evening check will look again.

## 5. Picking the product

Don't recommend a pesticide product or dose. That needs a local agronomist or the state agricultural university's package of practices.
