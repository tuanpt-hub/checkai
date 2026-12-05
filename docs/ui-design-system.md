# brand.ai.vn UI design system

Public pages (landing, `/kiem-tra`, `/r/<code>`) use the Dark Cyber visual system with a matching light theme, both in Plus Jakarta Sans. `<html data-theme="dark|light">` is set by an inline head script before first paint: saved choice (`localStorage` key `bai-theme`) first, otherwise the OS `prefers-color-scheme`. The header toggle is `.ds-theme-toggle[data-theme-toggle]`; light surfaces live in `[data-theme=light]` blocks at the end of `home.css` and inside `@media screen` in `site.css`, so print stays white in both themes. Internal workspace and Health Check Operations use the light workspace palette and Be Vietnam Pro/system fallback.

## Shared primitives
`public/design-system.css`: brand accents, public content width and gutters, spacing, radius, 44px target, keyboard focus, skip navigation, footer layout and state components. Theme surfaces remain local to each stylesheet. Do not override print colors with screen tokens.

## Acceptance
- U01: shared tokens consumed by landing, Health Check, report, workspace and Operations.
- U02: shared public wrapper/footer geometry; consistent footer content and links. Header retains contextual navigation.
- U03: reusable footer, state, skip-link and interaction primitives; existing specialized components remain intact.
- U04: browser checks at 390, 768 and 1440px.
- U05: Operations loading/empty/error/success, including filtered empty state; existing public form states remain intact.
- U06: admin-only workspace link from PR #74; API authorization unchanged.
- U07: keyboard skip links, focusable scrolling table, reduced motion for HC progress; existing landing motion behavior retained.
- U08: printable report removes screen minimum height and overflow constraints; keeps cards and headings together, existing A4 PDF regression remains required.

## Release limits
CI browser tests are synthetic. Review visual output on staging, run screen reader checks, inspect generated PDF pages and verify admin link on an authenticated session before production. Full legacy CSS/component refactor and sample audit report redesign are not included; they need a separate migration if requested.
