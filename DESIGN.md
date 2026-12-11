---
name: Clearday (Adapted for iStock)
source: https://foldline.co/id/design-md/clearday
filter: https://github.com/miqdadbadjuber/anti-slop
---

# iStock Design System — Clearday × Anti-Slop

## 1. Visual Direction
A bright, airy, high-clarity financial and inventory workspace modeled after Foldline's **Clearday** system and filtered strictly through **Anti-Slop** craft rules:
- **80% Surface (`#FCFCFE`)**: Calm near-white page ground that puts real operational numbers, IMEIs, and financial tables in full focus.
- **12% Cards & Trays (`#FFFFFF` / `#EEF2F8`)**: Pure white flat cards delimited by crisp `1px` hairline borders (`#E2E8F2`), paired with recessed `#EEF2F8` control trays.
- **One Deliberate Accent (`#1257E3`)**: Cobalt blue reserved strictly for primary actions, active navigation, key data emphasis, and focus rings. Zero purple-blue AI gradients, zero decorative glows, zero rainbow stripes.

## 2. Color Tokens (`:root`)
| Token | Hex | Role |
|---|---|---|
| `--primary` | `#1257E3` | Primary CTA, active destination, primary chart bar, link emphasis |
| `--primary-hover` | `#0E46BD` | Primary hover state |
| `--primary-pressed` | `#0B3A9E` | Primary active/pressed state |
| `--on-primary` | `#FFFFFF` | Text/icons on primary fill |
| `--surface` | `#FCFCFE` | Main application canvas |
| `--surface-card` | `#FFFFFF` | Cards, panels, modals, sidebar rail |
| `--surface-tray` | `#EEF2F8` | Recessed trays, search inputs, table headers, icon wells |
| `--tint` | `#DCEBFD` | Active nav fill, subtle cobalt highlight |
| `--sky-top` | `#1552C8` | Focused architectural cobalt accent band (Login hero panel) |
| `--text` | `#0F172A` | Primary ink |
| `--muted` | `#52627A` | Secondary text (WCAG AA compliant on `#FFFFFF` and `#FCFCFE`) |
| `--border` | `#E2E8F2` | Hairline structural border |
| `--border-strong` | `#CBD5E6` | Input & interactive control border |
| `--success` / `--success-soft` | `#0F7B56` / `#EAF7F1` | Cleared settlements, ready stock, positive margin |
| `--warning` / `--warning-soft` | `#B45309` / `#FEF6E6` | Pending settlements, receivables, maintenance |
| `--danger` / `--danger-soft` | `#C83042` / `#FDF0F2` | Overdue, delete actions, reversed/voided entries |

## 3. Typography
- **Display & Headings (`h1–h4`, KPI titles):** `Figtree`, weights `500`–`600`, tight tracking (`-0.025em`). Primary hero headline emphasizes a single phrase in `--primary` (`#1257E3`) or crisp light sky on dark cobalt.
- **Body & All Numeric Data:** `Inter`, weights `400`–`600`, `font-variant-numeric: tabular-nums` enforced on all IDR currency amounts, IMEIs, quantities, and dates.
- **Monospace (`IMEI`, invoice numbers, keys):** `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` used strictly for identifiers, never for decorative headings.

## 4. Elevation, Shapes & Spacing
- **Radii:** `--radius-sm: 6px` (tags/inputs), `--radius-md: 10px` (buttons, nav rows, icon wells), `--radius-lg: 14px` (cards, modals), `--radius-pill: 999px` (semantic status badges and fixed copyright pill only).
- **Elevation:** Cards sit flat (`box-shadow: none; border: 1px solid var(--border)`). Shadows are reserved strictly for floating layers (modals, dropdowns, CRUD popups, fixed footer pill).
- **Glassmorphism Cap (Anti-Slop R-10):** Maximum 1 surface (sticky topbar translucency `rgba(252,252,254,0.92)`). All cards, sidebar, and inputs are solid.

## 5. Anti-Slop Quality Gates Applied
- **No Generic Purple-Blue Gradients or Glow Orbs (R-01, R-13):** Eliminated all violet gradients, blurred ambient orbs, and glowing shadows.
- **No Decorative Emoji (R-04):** Zero emoji in headings, buttons, or labels.
- **No Redundant Eyebrow Pills (R-09):** Removed duplicated pill badges above H1 headlines.
- **No Decorative Left/Top Color Stripes (R-01, R-31):** Removed rainbow top borders on KPI cards; colored indicators appear only for real semantic state.
- **No Endless Decorative Loops (R-19):** Motion is functional only (hover/press feedback, modal enter, auth transition progress).
- **Sized Media & Zero CLS (R-40):** Explicit `width`/`height` on images, `fetchpriority="high"` on primary hero visual.
- **Code Comment Hygiene (`antislop-code`):** No ASCII banner dividers or obvious line narration; comments explain only business constraints, accounting invariants, or security boundaries.
