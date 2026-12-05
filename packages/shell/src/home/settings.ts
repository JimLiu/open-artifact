/**
 * Settings → Access, as logic: moved to the library page's settings logic (`@openartifactsai/library-page/settings`),
 * which the settings view and the Shell share. Re-exported here so the Shell's imports stay as they were.
 */

export {
  alwaysAllowOf,
  alwaysAllowRequest,
  alwaysSourceOf,
  limitsRequestOf,
  typeAllowancesOf,
  type AlwaysAllow,
  type LimitsDraft,
  type TypeAllowance,
} from '@openartifactsai/library-page/settings';
