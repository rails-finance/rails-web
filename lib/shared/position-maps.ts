// Where a position page draws its map: a Vercel preview and `next dev`
// (rails-ops reference/app-anatomy.md, O13.22). One rule for the first views,
// their maps, the Map tab and the routes that answer them; server-only by its
// use of the deployment's environment. Any other environment, one that names
// itself nothing included, draws none.

export function positionMapsShown(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return env.VERCEL_ENV === "preview" || env.NODE_ENV === "development";
}
