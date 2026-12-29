/**
 * Limits for one asset and its texts. Those for a whole workspace are settings of the API, because an
 * operator may change them.
 */
export const ASSET_LIMITS = {
  name: 120,
  description: 2000,
  /** Manufacturer, model, serial number and external inventory number. */
  identification: 100,
  addressLabel: 60,
  /** The database has the same limit. */
  addresses: 20,
  tags: 20,
  relationships: 200,
  locationName: 80,
  /** The database has the same limit. */
  locationLevels: 6,
  tagName: 40,
} as const;
