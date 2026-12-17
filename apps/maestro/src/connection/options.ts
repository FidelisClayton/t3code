// Each of these shrinks what the server sends; Maestro needs no keybindings or full settings.
// Connection.layerWithOptions and the server atoms in state/atoms.ts must use the same set.
export const CLIENT_CAPABILITY_OPTIONS = {
  omitKeybindings: true,
  sparseSettings: true,
  providerCatalogsOnDemand: true,
  providerCatalogDigests: true,
  providerStatusDeltas: true,
  usageLimitSources: true,
} as const;
