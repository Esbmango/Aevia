/** Local candidate only: bounded full requests; remote Free CPU acceptance is still required. */
export const STAGING_BODY_BYTES = 1_048_576;
// Leave room for the backup source, signed preview intent and restore request envelope.
export const STAGING_STATE_BYTES = STAGING_BODY_BYTES - 16_384;
