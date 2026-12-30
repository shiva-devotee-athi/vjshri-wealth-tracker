# Design System: Emerald and Warm Cream

## Brand and layout
- Name: **VJshri WEALTH & MEMBERSHIP**. Use `Logo` / `Mark` from `components/logo.tsx`.
- Signed-in screens: left sidebar (top bar on small screens).
- Tables: `DataTable` only. Show the few important columns, everything else in the right drawer; 20 rows per page; no horizontal scroll.

Source of truth: `ui-framework/app/styles/tokens.css`. Component styles: `app.css`.

## Colours
| Token | Value | Use |
|---|---|---|
| `--color-primary` / `-hover` | `#14532D` / `#0F3F22` | Primary buttons, active navigation |
| `--color-accent` / `-hover` | `#D4A373` / `#C18D5C` | Selected chips, "new" and "invited" badges, week squares |
| `--bg-canvas` | `#F5F7F6` | Page background (cool off-white) |
| `--color-white` | `#FFFFFF` | Cards, dialogs, inputs |
| `--gray-50` / `100` / `200` / `300` | `#EEF2F0` / `#E4EAE7` / `#D6DEDA` / `#B3BFB9` | Table headers, hover, borders, disabled |
| `--gray-500` / `700` | `#78716C` / `#44403C` | Captions / secondary text |
| `--text-primary` | `#292524` | Body and headings |
| `--color-black` | `#11100F` | Deep ink accents |
| `--color-danger` / `--bg-danger` | `#9B1C1C` / `#FBE4E2` | Errors, suspended, dropped, rejected |

Dark text goes on accent; white text goes on primary. Never use the accent for body text on the page background (too low contrast).

## Loading states
- First load: `Splash`. Data loading: `Skeleton` from `components/loader.tsx`. No plain "Loading" text.
- Text on the primary colour is `#FFFFFF`.

## Type, spacing, shape
- System sans. Sizes: `--text-xs` to `--text-xl` (0.78125rem to 1.75rem). Body line height 1.55.
- Spacing steps of 0.25rem: `--space-1` to `--space-12`.
- Radius: `--radius-sm` controls, `--radius-md` cards, `--radius-pill` badges and chips.
- Controls: `--control` (2.375rem), `--control-sm` (2rem). Container: `--container-max` (70rem).
- Tabular numerals everywhere, for rupee amounts.

## CSS rules (enforced by `tests/csstest.test.ts`)
1. No `px`. Use a token, else `rem`, `%`, `fr` or viewport units. Media queries use `rem`.
2. Raw colours only in `tokens.css`.
3. No `!important`.
4. No inline `style={}` in components.
5. Every `var()` must be defined.
6. The four brand colours must not change without updating this file and the test.

Run: `pnpm --filter web test:run`

## Components and writing
- Reuse `components/ui.tsx`: `Field`, `Badge`, `Modal`, `ErrorNote`, `AuthCard`, `Weeks`.
- The 52-square week grid is the signature element; use it sparingly.
- Sentence case. Buttons say what happens ("Add and send invite").
- Form errors appear beside the form; toasts only confirm actions.
- Keep visible focus, labelled inputs and a single column below 47.5rem.
