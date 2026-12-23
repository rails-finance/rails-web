// Where a position page draws its map: everywhere but production (Miles, 13
// Dec 2026). One rule for the first views' maps, the Map tab and the routes
// that answer them; server-only by its use of the deployment's environment.

export function positionMapsShown(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return env.VERCEL_ENV !== "production";
}
