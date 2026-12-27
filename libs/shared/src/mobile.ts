/**
 * Pure, runtime-agnostic subset of `@ai-news/shared` for React Native / Metro.
 * Avoids pulling in `uuid` or `Buffer` helpers used only on the server.
 */
export * from './expression';
export * from './statistics';
export * from './escape';
