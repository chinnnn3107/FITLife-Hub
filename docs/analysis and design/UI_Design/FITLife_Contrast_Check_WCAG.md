# FITLife colour contrast check (WCAG 2.1 AA)

Sprint 3 feedback: some text and background colours had low contrast. This check covers the design tokens and component colours of the application (`src/client/css`) and of the interactive prototype (`docs/analysis and design/FITLife_UI_UX_Prototype.html`), which share the same tokens.

**Thresholds (WCAG 2.1 AA):** normal text 4.5:1 (SC 1.4.3); large text (18pt, or 14pt bold) 3:1; borders of form controls and other UI components and meaningful graphics 3:1 (SC 1.4.11). Disabled controls are exempt from both criteria, but their text was raised to 4.5:1 anyway. Ratios use the WCAG relative-luminance formula.

## Changed colour pairs (before / after)

| Pair | Token / rule | Before | Ratio | After | Ratio | Needed |
|---|---|---|---|---|---|---|
| Muted text (labels, captions) on page background | `--color-text-muted` | `#66757D` on `#F3F6F7` | 4.39:1 ✗ | `#5A6870` on `#F3F6F7` | 5.30:1 ✓ | 4.5:1 |
| Muted text on muted tile / table header | `--color-text-muted` | `#66757D` on `#F1F5F6` | 4.34:1 ✗ | `#5A6870` on `#F1F5F6` | 5.24:1 ✓ | 4.5:1 |
| Muted text on card | `--color-text-muted` | `#66757D` on `#FFFFFF` | 4.77:1 ✓ | `#5A6870` on `#FFFFFF` | 5.76:1 ✓ | 4.5:1 |
| Placeholder text on input | `--color-text-subtle` | `#7A8890` on `#FFFFFF` | 3.65:1 ✗ | `#5F6D75` on `#FFFFFF` | 5.34:1 ✓ | 4.5:1 |
| Disabled button / field text | `--color-text-subtle` | `#7A8890` on `#F1F5F6` | 3.33:1 ✗ | `#5F6D75` on `#F1F5F6` | 4.87:1 ✓ | 4.5:1 |
| White text on gradient (pass card, booking hero, login art) - lightest stop | `--gradient-primary` | `#FFFFFF` on `#22C3D6` | 2.13:1 ✗ | `#FFFFFF` on `#0E7490` | 5.36:1 ✓ | 4.5:1 |
| Muted text on gradient - lightest stop | `--gradient-primary` | `#E0F7FA` on `#22C3D6` | 1.92:1 ✗ | `#E0F7FA` on `#0E7490` | 4.81:1 ✓ | 4.5:1 |
| Input / select / textarea border | `--color-control-border (new)` | `#D9E1E4` on `#FFFFFF` | 1.33:1 ✗ | `#7E8B92` on `#FFFFFF` | 3.50:1 ✓ | 3:1 |
| Outline button, icon button, VI/EN toggle border | `--color-control-border (new)` | `#C9D3D7` on `#FFFFFF` | 1.52:1 ✗ | `#7E8B92` on `#FFFFFF` | 3.50:1 ✓ | 3:1 |
| Input border on muted surface | `--color-control-border (new)` | `#D9E1E4` on `#F1F5F6` | 1.21:1 ✗ | `#7E8B92` on `#F1F5F6` | 3.19:1 ✓ | 3:1 |
| Counter bar label on dark bar (prototype) | `.cbar .mb-mono` | `#7A8890` on `#0E1B22` | 4.80:1 ✓ | `#C9D3D7` on `#0E1B22` | 11.50:1 ✓ | 4.5:1 |
| Rating stars on white (prototype) | `.stars` | `#F59E0B` on `#FFFFFF` | 2.15:1 ✗ | `#B45309` on `#FFFFFF` | 5.02:1 ✓ | 3:1 |
| Login art eyebrow and role line on gradient (prototype inline styles; app `.login-art__eyebrow`) | `--color-on-gradient-muted` | `#22C3D6` / `#C9D3D7` on `#0E7490` | 2.51:1 / 3.52:1 ✗ | `#E0F7FA` on `#0E7490` | 4.81:1 ✓ | 4.5:1 |

The counter-bar label kept its old colour (`#7A8890`, 4.80:1) before the change; it is listed because it reads `--color-text-subtle`, which is now darker and would have dropped to 3.28:1 on the dark bar. The rule now uses `--color-line`.

## Pairs checked that already pass (unchanged)

| Pair | Colours | Ratio |
|---|---|---|
| Body text on page background | `#0E1B22` on `#F3F6F7` | 16.13:1 |
| Secondary text on card | `#3B4A52` on `#FFFFFF` | 9.18:1 |
| Primary button text | `#FFFFFF` on `#0E7490` | 5.36:1 |
| Primary link on card | `#0E7490` on `#FFFFFF` | 5.36:1 |
| Info badge, alert, sidebar group label | `#0E7490` on `#E6F6FA` | 4.83:1 |
| Secondary (soft teal) button, notice | `#155E75` on `#E6F6FA` | 6.55:1 |
| Success badge | `#1A2E05` on `#BEF264` | 11.19:1 |
| Warning badge / alert | `#92400E` on `#FFF8EB` | 6.71:1 |
| Danger badge / button | `#C9302C` on `#FFF5F5` | 4.98:1 |
| Dark button / active menu item | `#F3F6F7` on `#0E1B22` | 16.13:1 |
| Focus ring and focused field border | `#0E7490` on `#FFFFFF` | 5.36:1 |

## Other fixes

- Cancelled PT sessions were shown at 70 % opacity, which pulled their text below 4.5:1. They now keep full opacity and use the muted text colour (app `.session.cancelled`, prototype `.session.cancelled`).
- Prototype: the "per month" line under landing prices used 65 % opacity; it now uses the muted text colour (`#B7C5CB` on the dark plan card, 9.90:1).
- The select chevron icon uses the new muted colour.

## Where the tokens live

- Application: `src/client/css/tokens.css` (`--color-text-muted`, `--color-text-subtle`, `--gradient-primary`, new `--color-control-border`), used by `components/form.css`, `components/button.css`, `layout.css`, `pages/retail.css`, `pages/member-home.css`.
- Prototype: the `:root` block and the `input, select, textarea`, `.btn`, `.iconbtn`, `.langtog`, `.mb-btn`, `.filter-tabs button`, `.cbar .mb-mono`, `.stars` rules in `FITLife_UI_UX_Prototype.html`.
