# Visual regression restore review

**Status: one-time review of candidate a9da358d2ee05a682336216cbe6f4dc318503d55 (tree 6f0893f99fcb8fddf0ab580f0a81cdb4c6b8f6ce), recorded under the owner's written authorization of 2026-11-29 to complete the visual regression fix, its tests, the release compatibility check and the deployment autonomously.** It applies to this exact candidate only; `PROTECTED_PATHS` is unchanged and no path is exempted for later changes.

## What changed (against the previous reviewed candidate 22d8766)

Presentation only, restored from the source before Phase 4 / Visual Refresh A and mapped onto the new tokens. The new logo, Oxford Navy palette, type, bilingual copy and layout are unchanged.

| File | Change |
|---|---|
| `components/boot-sequence.tsx` | Launch screen markup gets back the original two-sided rails (`boot-rail boot-left/right`) and the two-line track (`boot-track` with two halves) above "正在连接…" (as in faecd94^). No change to readiness, timing gates or props. |
| `app/styles/interface.css` | One appended block: the original rail/track rules and `boot-left`/`boot-right` motion (850 ms / 1 s); the original page-title entrance (eyebrow 300 ms + 35 ms, title 360 ms + 70 ms, subtitle 240 ms + 130 ms, sliding in from the left; d210423^) on a title-only keyframe; the original liquid-glass material (blur and saturation, translucency, gloss highlight, edge light, depth, grid background) on the layers that float above content: sidebar, mobile bar, dialogs with their overlay, and the running timer. Fallbacks for reduced transparency and for browsers without backdrop blur support; reduced motion turns the restored motion off. |
| `app/styles/tokens.css` | `--boot-accent` (previously unused) now follows `--primary`, so the restored lines take the brand colour in light and dark. |
| tests | Behavior: the launch keeps the original connecting lines and motion. Interaction: rails and track (count, motion, join, colour) in light and dark; title entrance timing and direction; glass on sidebar, dialog, overlay and mobile bar in light and dark; reduced-transparency fallback; the 250 ms navigation bound now excludes only the restored title entrance (checked at its original 430 ms). Computed-style and screenshot references updated for the intended surfaces. |

## Boundaries

- No change to save, sync, protocol, authentication, account isolation, the database, the Worker, the API, integrations or ML. The Worker bundle stays 04aecef0e42f… (byte-identical to the live daily version).
- Content panels keep the flat layout of the new design; the glass material is restored where the original source applied it to floating layers. The command-palette dialog keeps its solid surface, as in the original source, because a backdrop blur would break its fixed positioning.
- Where the material came from: the liquid-glass rules were already overridden by the stage interface layer of 2026-09-25 (54ac909), before the 2026-11-25 daily version; the rules restored here are those original rules.

## Evidence

Local gates on candidate a9da358 (2026-11-29), synthetic data only:

| Gate | Result |
|---|---|
| tsc | pass |
| ESLint | 58 findings (28 errors, 30 warnings), the same set as main |
| behavior / release / PWA | 284/284 · 14/14 · 9/9 |
| release:check | compatibility_review_required for exactly the three presentation files above (this review) |
| staging / access / recovery / export | 135 pass + 1 skip · 2/2 · 23/23 · 11/11 |
| Old and new Protocol 2 clients | 2/2; compiled staging modules byte-identical to bf835cc |
| Visual / interaction (threshold 0) | 490 passed, 278 skipped, including the new restored-feature tests; references renewed for the intended surfaces only (no layout or height change in any of the 288 screens) |
| CSP smoke / offline page | 0 violations · 11 scenarios |
| Worker / restore bundle | 04aecef0e42f… / 926336bc87f2… (unchanged, same as live) |
