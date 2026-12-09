export interface ReactionCatalogEntry {
  readonly reactionId: string;
  readonly version: number;
}

export const TENANCY_RELIABLE_REACTIONS_CATALOG: Record<string, readonly ReactionCatalogEntry[]> = {
  'TenancyActivatedDomainEvent.v1': [],
};
