import 'i18next';

declare module 'i18next' {
  interface CustomTypeOptions {
    // v27 defaults this to true and rejects t() wrappers typed as (key, options?) => string.
    // Keep the v26 behaviour until those wrappers are typed against TFunction.
    strictInterpolationChecks: false;
  }
}
