/** Compatibility helpers: this private workspace has no published npm versions or probe cache. */
export function _resetNpmRegistryCache(): void {}

export async function isSquadCliVersionPublished(_version: string, _timeoutMs?: number): Promise<boolean> {
  return false;
}
