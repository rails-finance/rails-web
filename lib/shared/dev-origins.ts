// The hosts `next dev` serves its scripts to besides localhost, so a phone on
// the same network can open a local server: RAILS_DEV_ORIGINS, hostnames
// separated by commas. Unset, only localhost is served. `next build` and
// `next start` do not read it.

export function devOrigins(env: Record<string, string | undefined>): string[] | undefined {
  const hosts = (env.RAILS_DEV_ORIGINS ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);
  // A wildcard would let any site on it read this server's scripts.
  const wild = hosts.find((h) => h.includes("*"));
  if (wild) throw new Error(`RAILS_DEV_ORIGINS takes whole hostnames, and "${wild}" is a pattern`);
  return hosts.length ? hosts : undefined;
}
