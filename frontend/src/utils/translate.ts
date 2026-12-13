/**
 * Structural type for a translator passed down as a prop. i18next 27's own `TFunction`
 * is a branded overload set that a plain `(key, options?) => string` cannot receive, so
 * components accept this instead; both a `t` from `useTranslation` and a test stub fit it.
 */
export interface TranslateFn {
  (key: string): string;
  (key: string, options: Record<string, unknown>): string;
}
