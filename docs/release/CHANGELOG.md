# Version record

## 1.0.0 (2026-11-30), maintenance mode

Source `04e43494f520` (reviewed candidate `a9da358`), Cloudflare version `979f5d35-a4ea-4639-9989-6bebcf07b240` on `aetiva-staging`.

- Visual Refresh A: Oxford Navy and Warm Ivory design tokens, components, brand symbol and wordmark, Instrument Sans.
- Chinese/English interface (i18n-1 and i18n-2) and copy cleanup.
- Motion: instant navigation, launch motion, 600 ms completion feedback that appears only after a confirmed save.
- Restored from the earlier source: the launch connecting lines, the page-title entrance, and the liquid-glass material on the sidebar, mobile bar, dialogs and running timer.
- Offline page under the Worker CSP; offline cache `aevia-offline-v5` holds only the offline page and its script.
- Release gate: Protocol 2 contract retained; compatibility floor `a9da358`.

Unchanged: D1 schema and data, Access, secrets and variables, the Integration and Assistant APIs, writer Protocol 2, and the Worker bundle (`04aecef0e42f…`).

## Earlier daily versions

| Date | Cloudflare version | Source | Note |
|---|---|---|---|
| 2026-11-29 | `6ad673d3-e53b-4ecd-9bae-da4dbd0e48ca` | `1d317fa` | Visual Refresh A before the visual restore; first rollback target |
| 2026-11-25 | `7f024ad4-038c-4105-b44e-1f7f3036b3a9` | `bf835cc` | FINAL-001; second rollback target |
| 2026-11-17 | `3e72cc1e-d8e0-422c-a466-0fb224a3bf5a` | `864883e` | Protocol 1: never roll back to it |
