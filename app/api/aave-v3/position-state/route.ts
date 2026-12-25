import { NextRequest, NextResponse } from "next/server";
import { answerBlocks } from "@/lib/api/grouped-blocks";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { proxyCacheControl } from "@/lib/api/proxy-cache";
import { resolveErc20Meta } from "@/lib/sources/chain/erc20-meta";
import type { AaveV3PositionState } from "@/lib/aave-v3/position-state";
import { publicErrorMessage } from "@/lib/api/public-error";

// The position state of an Aave V3 Ethereum account around one event's
// transaction (rails-ops TO-DO-ui-jobs §19): each reserve's exact balance before
// and after, the collateral flags and eMode, the prices and settings at the
// block, and the account figures derived from them. rails-server computes all
// of it; this hop names the reserves the index has no symbol or decimals for,
// and passes the answer on. A refusal keeps its `code` (`event_not_found`,
// `not_settled`) so the card can say which.
//
// Cacheability is the server's call — long only when the answer is complete —
// so the upstream header is forwarded and no fallback is invented here.
//
// The path stays out of `/timeline`: the Vercel Firewall denies the 61st
// request a minute per IP to any path containing `/timeline` (rails-ops
// playbooks/deployment.md, "Vercel Firewall rules"), and the price chart's
// health view asks ~40 of these on one page load, which spent the budget
// that a folder open on the same page then met as a 403.
// Node runtime.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RAILS_API_URL = process.env.RAILS_API_URL;

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const TX_HASH = /^0x[0-9a-fA-F]{64}$/;

// A group's answer is out by 20 s (lib/api/grouped-blocks.ts).
export const maxDuration = 30;

/** The blocks of a group (`blocks=`, lib/api/grouped-blocks.ts) read together. */
const AT_ONCE = 2;

export async function GET(request: NextRequest) {
  return (await answerBlocks(request, AT_ONCE, atBlock)) ?? atBlock(request);
}

async function atBlock(request: NextRequest) {
  const readerIp = readerIpFromRequest(request);
  if (!RAILS_API_URL) {
    console.error("RAILS_API_URL environment variable is not set");
    return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
  }

  const params = request.nextUrl.searchParams;
  const wallet = params.get("wallet");
  const market = params.get("market");
  const block = params.get("block");
  const tx = params.get("tx");
  if (!wallet || !ADDRESS.test(wallet) || !market || !block || !/^\d+$/.test(block) || !tx || !TX_HASH.test(tx)) {
    return NextResponse.json(
      { error: "wallet, market, block and tx are required", code: "bad_request" },
      { status: 400 },
    );
  }

  try {
    const qs = new URLSearchParams({ wallet, market, block, tx });
    const url = `${RAILS_API_URL}/api/aave-v3/timeline/position-state?${qs.toString()}`;
    const response = await fetch(url, createAuthFetchOptions(undefined, readerIp));
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        code?: string;
        error?: string;
        message?: string;
      } | null;
      return NextResponse.json(
        {
          error: body?.error ?? response.statusText,
          code: body?.code ?? "upstream_error",
          ...(body?.message ? { message: body.message } : {}),
        },
        { status: response.status },
      );
    }
    const state = (await response.json()) as AaveV3PositionState;
    // The index names most reserves; a new listing it has not named yet is
    // resolved from the token itself. Decimals are filled only from a token that
    // answered: the resolver's fallback is a guess, and a balance scaled by a
    // guess would read as a real figure.
    const unnamed = state.reserves.filter((r) => r.symbol == null || r.decimals == null).map((r) => r.reserve);
    let unread = false;
    if (unnamed.length > 0) {
      const metas = await resolveErc20Meta(unnamed);
      state.reserves = state.reserves.map((r) => {
        const meta = metas.get(r.reserve.toLowerCase());
        if (!meta) return r;
        // A token whose decimals did not load is left unscaled, and the
        // answer is not kept: the next read asks again.
        if (r.decimals == null && meta.unresolved) unread = true;
        return {
          ...r,
          symbol: r.symbol ?? meta.symbol,
          decimals: r.decimals ?? (meta.named === false || meta.unresolved ? null : meta.decimals),
        };
      });
    }
    return NextResponse.json(state, {
      headers: unread ? { "Cache-Control": "no-store" } : proxyCacheControl(response),
    });
  } catch (error) {
    console.error("Error reading aave-v3 position state:", error);
    const message = publicErrorMessage(error, "Failed to read position state");
    return NextResponse.json({ error: message, code: "proxy_error" }, { status: 500 });
  }
}
