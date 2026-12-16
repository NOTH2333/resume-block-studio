/**
 * Public source repository seed entry point.
 * Strictly re-exports 100% sanitized demo data (zero real PII).
 * Real personal data lives exclusively in local disk JSON & GitHub Private Vault.
 */
export {
  DEFAULT_HEADER,
  INITIAL_CATEGORIES,
  SCHEMA_VERSION,
  createInitialLibraryItems,
  createInitialSeedState,
  hydrateVariantMetadata,
} from './demoSeedData';
