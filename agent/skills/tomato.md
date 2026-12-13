---
description: Tomato know-how for the morning decision - rain cracking on ripe fruit, how fast ripe fruit loses value, picking gaps, thrips notes. Load when the crop is tomato.
---

# Tomato

Every fact has a source or is marked **assumption** (a model number the farmer can correct).

## Rain on ripe fruit: a reason to pick today

- Rain (or heavy watering) after a dry spell makes ripening tomatoes take up water fast; the skin can't keep up and the fruit **cracks or splits**. All common types are prone. When rain is expected after dry weather, extension advice is to **harvest nearly-ripe fruit before the rain**.
  Sources: University of Missouri Extension, https://extension.missouri.edu/news/conditions-are-right-now-for-cracking-splitting-tomatoes ; University of Delaware, https://www.udel.edu/academics/colleges/canr/cooperative-extension/fact-sheets/fruit-cracking-in-tomato/ ; UMass Extension, https://www.umass.edu/agriculture-food-environment/vegetable/fact-sheets/tomato-fruit-cracking
- Same sources: even soil moisture lowers cracking. A sudden heavy irrigation on dry soil can do it too, which is one more reason not to flood a dry field right before rain.
- How much of the lot cracks: **assumption** 5% of value (`rainCrackLoss` in the morning data). Say it's a guess.

## Ripe fruit is a battery that leaks

- The problem says "some will over-ripen in 3–4 days". The engine uses `ripeDaysLeft = 3`.
- Loss while waiting: **assumption** 5% of value per day, so 10% over 2 days; 15% per extra day after over-ripening starts. These drive the waiting break-even (today's price ÷ (1 − loss)). If he says "only 5% will spoil", re-run with `overrides.spoilagePerDay`.
- We do **not** forecast price rises. Waiting pays only if the price clears the break-even, and nobody knows that in advance.

## Picking gap

- Tomatoes are picked repeatedly; the gap between pickings is the farmer's call (**assumption**: a few days). After a spray, the next picking must wait the label's interval; the tool gives the exact earliest time.

## Thrips on tomato

- Thrips feed on leaves and flowers and can spread viruses in tomato (**no source attached yet: verify before the demo**). **We don't diagnose** from a description. If he describes damage, say it sounds like it could be thrips and suggest showing a leaf to the local agri officer / KVK.
- Never name a product or dose.
