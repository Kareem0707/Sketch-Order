# Image rules — Sketch Order templates (2026-12-06, Phase B)

## The hard rule (B4): NO women's images in ANY template

No photo showing a woman may be used as a `previewImage` or a product
image in `src/components/studioData.ts`. "Showing a woman" covers: a model,
a portrait, a body part (legs, torso, hands with nail polish / a ring),
a silhouette with a ponytail/bun/feminine outline, and a woman visible
even in the background of a group shot. The same rule is recorded as a
comment at the top of `studioData.ts` (near the header comment).

Children's photos: use boys, or gender-indeterminate infants only
(a baby in a swim ring whose gender cannot be told). No photos of girls —
a toddler girl was replaced with boy photos in `leabti-kids` /
`kiddo-fashion` on 2026-12-06 out of caution, even though the rule as
written covers adult women.

## How replacements are chosen

In order of preference:

1. **Men** — a man wearing / using the product (e.g. man in a white tee
   for a tee product, man in a blue suit for a blazer, male surfer for
   swim shorts, cyclists for a supplements store).
2. **Product-only / flat-lay / detail shots** — the garment or product
   alone: folded jeans, jeans on hangers, a leather jacket flat-lay,
   a watch product shot, a perfume bottle, a makeup flat-lay.
3. **Garment-on-hanger shots** — a rack of clothes, shirts on hangers,
   a hoodie + jeans on hangers. Used for women's garments that cannot be
   shown on a model (dresses, blouses, abayas): the photo shows the
   garment, never the wearer.
4. **Rename the product** — when no fitting photo exists at all
   (no skirt flat-lay, no dress-on-hanger, no swim-shorts flat-lay in
   the codebase), rename the product to a garment that DOES have a
   fitting photo and adjust the description + price to stay realistic
   in EGP (e.g. a midi skirt became wide-leg fabric trousers with the
   men's-chinos-legs photo; a women's one-piece swimsuit became a men's
   beach tee; a teddy-bear plush became a kids' swim float because the
   photo showed a baby in a float ring). Prices are only changed when
   the new product type demands it (a tee is not priced like a dress).

## Sourcing new images

- Prefer Unsplash photo IDs **already in the codebase** (214 distinct
  IDs were in use before this pass; reuse is normal — some IDs serve
  9 templates).
- A NEW Unsplash ID is allowed only if it **resolves** (`curl -I`
  → HTTP 200 on `images.unsplash.com`) **AND** is **viewed** before use.
  Never invent an ID, never use one from memory unverified.
- Unsplash's own site is not fetchable from this VM (domain blocked),
  so new IDs are found from recalled well-known photos and verified
  with `curl` + a visual check. IDs that resolve but show the wrong
  thing (e.g. a group of women doing yoga, a woman in a red dress) are
  discarded, not used.
- Five new IDs were added 2026-12-06, all verified + viewed:
  - `photo-1502680390469-be75c86b636f` — man surfing inside a wave
  - `photo-1564859228273-274232fdb516` — man from behind in a white beach tee
  - `photo-1520250497591-112f2f40a3f4` — resort pool, no people
  - `photo-1556905055-8f358a7a47b2` — outfit flat-lay (sweater + jeans + beanie + watch)
  - `photo-1523381210434-271e8be1f52b` — green tees on wooden hangers

## Audit method (2026-12-06)

- All 214 distinct Unsplash IDs in the file were downloaded and viewed
  as labelled contact sheets (18 sheets), ordered by risk
  (fashion/beauty first, then general, then food/electronics/home/
  sports/kids). Ambiguous images (cropped torsos, hoodies from behind,
  hands, background figures) were re-viewed individually at full size.
- Coverage: 214/214 distinct IDs viewed; 26 images replaced as
  women's images (B4) + 101 product edits total (B4+B5, 49 of them
  renames). See the Phase B report for the full old → new list.

## Kept-but-borderline (judgement calls, re-check if the rule tightens)

- `photo-1591047139829-d91aecb6caea` — tan bomber jacket on a hanger;
  a bare forearm holds the hanger, gender indeterminable, the jacket
  is the subject. Kept.
- `photo-1603252109303-2751441dd157` — white shirts on hangers; a hand
  holds the rail, gender indeterminable. Kept.
- `photo-1556821840-3a63f95609a7` — person from behind in a grey hoodie,
  hood up, flying a drone; no feminine markers. Kept.
- `photo-1509942774463-acf339cf87d5` — person in an orange hoodie wearing
  a gas mask; face fully covered. Kept.
- `photo-1503341504253-dff4815485f1` — young man in a black graphic tee,
  verified male at full size. Kept.
- `photo-1519689680058-324335c77eba` — infant in a swim ring, gender
  indeterminable. Kept.
- `photo-1524592094714-0f0654e20314` was REPLACED (a feminine hand with
  a ring holding a watch) — hands that are clearly a woman's count as
  showing a woman. The replacement is the steel chronograph product
  shot `photo-1523170335258-f5ed11844a49`.

## Brand-in-image notes (not fixed in this pass — separate decision)

A few kept photos show a trademark in the image itself: a Chanel Coco
perfume bottle (`photo-1592945403244-b3fbafd7f539`, used by all perfume
products), a Netflix logo on a TV (`photo-1522869635100-9f4c5e86aa37`,
cinehome), an OpenAI logo on a phone (`photo-1676299081847-824916de030a`,
ChatGPT Plus subscription), a Xiaomi power bank
(`photo-1609091839311-d5365f9ff1c5`), Pokémon cards
(`photo-1613771404721-1f92d799e49f`). These are real product photos, not
copied brand assets in the code, but replacing them with unbranded
equivalents is still open if the owner wants it.
