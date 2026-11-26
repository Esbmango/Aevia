// Browser chrome colours (theme-color, manifest, startup background). The CSS tokens in app/styles/tokens.css are the
// source of truth for everything else; tests/behavior/theme.test.ts keeps these values equal to the token canvas colours.
export const THEME_COLOR = {light: '#F9F7F2', dark: '#0E1624'} as const;
export type ThemeName = keyof typeof THEME_COLOR;
