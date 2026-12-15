// When lib/api/fetch-uniswap.ts merges the dev V4 token-amount fixture
// (lib/uniswap/dev-v4-amounts-fixture.ts) into a position's answer: on a dev
// server started with NEXT_PUBLIC_UNISWAP_V4_AMOUNTS_FIXTURE=1, never in a
// production build, whatever the flag says.

export function devV4FixtureOn(env: { NODE_ENV?: string; NEXT_PUBLIC_UNISWAP_V4_AMOUNTS_FIXTURE?: string }): boolean {
  return env.NODE_ENV !== "production" && env.NEXT_PUBLIC_UNISWAP_V4_AMOUNTS_FIXTURE === "1";
}
