# HideOut24 design rules — read before changing any UI

The owner signed off on these designs (December 2026). Keep new and edited screens consistent
with them. **Do not restyle, "modernise" or swap the look for a generic template.** If a request
seems to need a different look, ask the owner first.

There are two looks, and each one has its own job:

| Area | Look | Pages |
|---|---|---|
| **Public site** (selling to hotels and guests) | Warm "front-desk ledger": cream paper, deep ink green, serif headlines, gentle motion | Landing `/`, For Hotels, Discover, hotel page `/public/:code`, checkout, booking result, guest sign-in, My Bookings, guest profile, Register your hotel |
| **Staff PMS and superadmin** (used all day) | Same brand colours and serif titles, but calm and dense. **No page animations.** | Everything behind the staff sign-in, plus `/superadmin` |

## Brand colours (both areas)
| Name | Hex | Use |
|---|---|---|
| Ink | `#0c2a21` | Headlines, primary text, sidebar, dark buttons on the public site |
| Leaf | `#047857` | Main buttons in the PMS, links, accents, "ready/available" |
| Paper | `#f4efe4` (public) / `#f7f5ef` (PMS background) | Page background |
| Mint | `#6ee7b7` | Small highlights on dark backgrounds only |
| Clay | `#c2551f` | Warnings and "payment not confirmed" accents on the public site |

Don't add new colours (no blue, purple, indigo, plain grey `slate-*`/`gray-*`). The staff app's
Tailwind tokens already point at these colours: `primary-600` is leaf, `primary-900` is ink, and
`text`, `text-muted`, `background`, `surface`, `border`, `secondary-*` are tuned to the warm
palette (see `frontend/tailwind.config.js`).

**Fonts:** serif **Fraunces** for titles only, and the system sans font for everything else
(tables, forms, numbers, buttons). Fraunces is loaded in `frontend/src/index.css` and
`frontend/src/pages/landing.css`.

## Public site — how to build a page
- Import `./landing.css` and put the class `lp` on the page root. That root sets the palette as
  CSS variables: `var(--ink)`, `--ink-soft`, `--leaf`, `--paper`, `--paper-2`, `--mint`, `--clay`.
- Titles: `lp-serif` + `text-4xl sm:text-5xl font-semibold`, with a small mono eyebrow above:
  `lp-mono text-xs font-semibold uppercase tracking-[0.2em] text-[var(--leaf)]`.
- Buttons are **pills**:
  - Primary: `rounded-full bg-[var(--ink)] text-white hover:bg-[var(--leaf)]`.
  - Secondary: `rounded-full border border-[#0c2a21]/20 hover:border-[var(--ink)]`.
- Cards: `rounded-3xl border border-[#0c2a21]/10 bg-white`. Inputs:
  `rounded-2xl border-[#0c2a21]/15 bg-[#fffdf8]`, with a leaf focus ring.
- Motion is in `landing.css` and every effect has a reduced-motion fallback:
  - `lp-fade` with an `animationDelay` stagger;
  - `lp-reveal` with the `useReveal` hook;
  - `lp-stamp`, which needs an `is-in` class on a parent or it stays invisible;
  - `lp-receipt` for the zigzag receipt edge.

  Use these effects instead of new ones. Keep motion subtle.
- Components shown outside an `lp` root, such as the sign-in pop-up, use literal hex values
  (`#0c2a21`, `#047857`) because the CSS variables aren't defined there.
- Use real product screenshots or real hotel photos. No stock "AI" illustrations, glowing
  gradients, emoji headings or claims the product can't back up.

## Staff PMS and superadmin — how to build a page
Use the shared classes from `frontend/src/index.css` instead of hand-made styles:

| Need | Use |
|---|---|
| Page title (one `h1` per page) | `className="page-title"` (add `flex items-center gap-2` if it has an icon) |
| Main button | `btn-primary` |
| Outline button | `btn-secondary` |
| Destructive button | `btn-danger` |
| Card or panel | `card` (`rounded-xl`, warm border, white) |
| Serif text elsewhere (sparingly) | `font-display` |
| Loading a list, table or page | `Skeleton`, `SkeletonRows`, `SkeletonTableRows`, `SkeletonCards`, `SkeletonLines` from `components/ui/Skeleton.jsx`. No full-page spinners; spinners only inside buttons. |
| Nothing to show | `EmptyState` from `components/ui/EmptyState.jsx` (icon, short title, one hint, optional action) |

Other rules for the staff app and superadmin:
- **Corners:** buttons and inputs use `rounded-lg`, cards use `rounded-xl`, and badges or pills
  use `rounded-full`. Don't use `rounded-2xl` or `rounded-3xl` on PMS screens.
- **Text weight:** buttons use `font-semibold`, never `font-black`.
- **No page animations:** no entrance animations, parallax or decorative motion on working
  screens. Staff use them all day.
- **Sidebar and superadmin header:** these use the ink gradient
  `from-primary-800 to-primary-900`. Keep the two the same.
- **Wording:** staff-facing text says "needs cleaning", never "dirty".

## Before you finish a UI change
1. Run `npx vite build` in `frontend`. It must pass.
2. Check the page at phone width (375px) and desktop width: no sideways scrolling, and no
   buttons hidden under the header or tab bar. For a full phone-layout check, the
   `mobile-layout` skill can help.
3. Change only how things look. Don't touch data fetching, validation, payments or booking
   logic as part of a design change.

Gotcha: if `localhost:5173` goes blank after `frontend/tailwind.config.js` changes, restart the
frontend dev server, because a server that is already running keeps the old config. Avoid using
new config-only class names inside `@apply` in `index.css`.
