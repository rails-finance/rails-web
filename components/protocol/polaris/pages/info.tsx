// About this explorer — the intro prose on the rail's sub-nav. The anatomy
// lives in ProtocolInfoShell; this file is the copy (Miles's text, 16 Oct 2026,
// in the Liquity V2 page's shape). It is also where the assets are explained:
// the card's tooltips no longer carry it (ui-jobs 356).

import Link from "next/link";
import { ProtocolInfoShell } from "@/components/shared/protocol-info-page";
import { infoMetadata } from "@/lib/shared/page-metadata";
import { polarisPaths } from "@/lib/polaris/routes";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { openPage } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

export const infoPage = (record: PolarisDeployment | null) =>
  openPage<object>(record, (d) => {
    const metadata = infoMetadata(d.session);

    const H = "mt-5 text-sm font-semibold text-foreground";
    const UL = "mt-1.5 list-disc space-y-1 pl-5";

    const intro = (
      <>
        <p>
          Every Polaris position on Sepolia, with its history. A position is a loan: pETH locked as collateral, a
          stablecoin borrowed against it. All numbers are test numbers, not money. Earn Pool deposits and Floor Loans
          have pages of their own.
        </p>

        <h2 className={H}>How it works</h2>
        <ul className={UL}>
          <li>
            Two markets: USDp tracks the dollar, GOLDp tracks gold. You lock pETH in one and mint that market&apos;s
            stablecoin against it.
          </li>
          <li>
            pETH is Polaris&apos;s collateral token. You buy it with ETH from a bonding curve, and its price rises as
            more ETH goes in.
          </li>
          <li>
            No holder chooses an interest rate. The primary rate moves with mints and redemptions at the peg stability
            module (PSM), and Polaris governance sets how strongly it reacts. A secondary rate rises as the
            market&apos;s debt-to-reserve ratio climbs.
          </li>
          <li>
            The PSM defends the peg: anyone can mint USDp or GOLDp directly against pETH, or redeem them for pETH.
            Nobody picks a position, so every open position takes a share.
          </li>
          <li>A position is an NFT, so it can change hands without being closed.</li>
          <li>
            A position also moves without its holder doing anything: interest is added to the debt, stability gains are
            credited against it, reward pETH is added to the collateral, and PSM activity applies its share.
          </li>
        </ul>

        <h2 className={H}>Listing</h2>
        <ul className={UL}>
          <li>One row per position: pETH collateral, debt, and current holder.</li>
          <li>
            Search by wallet or ENS name to see the positions that address holds on Sepolia. Names resolve on Ethereum
            mainnet, since Sepolia has no name registry this site reads.
          </li>
        </ul>

        <h2 className={H}>Position page</h2>
        <ul className={UL}>
          <li>
            Opening a position shows every event the market&apos;s contracts recorded. Each shows what the holder moved,
            plus everything the protocol applied at the same moment: interest, stability gains, reward pETH and the PSM
            share.
          </li>
          <li>
            Live figures come from the contracts at the latest block: collateral ratio against the minimum, current
            rate, and what has built up since the last event. The collateral&apos;s dollar value comes from the
            protocol&apos;s price feed.
          </li>
        </ul>

        <h2 className={H}>Markets page</h2>
        <ul className={UL}>
          <li>
            Puts the two markets side by side.{" "}
            <Link href={polarisPaths(d).markets} className={INLINE_LINK}>
              See the markets view
            </Link>
            .
          </li>
        </ul>

        <h2 className={H}>Testnet note</h2>
        <ul className={UL}>
          <li>Tokens are test tokens, and ETH and gold prices come from the protocol&apos;s testnet medianisers.</li>
          <li>Each medianiser combines up to three oracles into one price.</li>
          <li>
            A medianiser with no oracle flagged live answers its last accepted price. The price receipts say when.
          </li>
        </ul>

        <h2 className={H}>Earn Pool deposits</h2>
        <ul className={UL}>
          <li>
            Each market has an Earn Pool that repays the debt of liquidated positions. A deposit in it is an NFT, named
            by its market and number. Each liquidation burns a share of every deposit and pays pETH in its place, and
            the deposit also earns the market&apos;s stablecoin as yield.
          </li>
          <li>
            The pool writes what changed only when its holder deposits, withdraws or claims. A deposit&apos;s page reads
            the rest from the pool at the latest block: the deposit now, and the pETH and yield the next of those would
            pay.{" "}
            <Link href={polarisPaths(d).deposits} className={INLINE_LINK}>
              See the deposits
            </Link>
            .
          </li>
          <li>Deposit #2 in each pool is held by the market&apos;s savings vault (sUSDp, sGOLDp).</li>
        </ul>

        <h2 className={H}>Floor Loans</h2>
        <ul className={UL}>
          <li>
            A Floor Loan borrows WETH from the protocol&apos;s reserve against fpETH, the floor part of pETH. Its price
            in WETH only rises, so a loan against it can&apos;t be liquidated.
          </li>
          <li>
            The debt is a number of shares, and each fee the reserve charges raises the debt per share. A loan&apos;s
            page states its debt, its cost so far, and its collateral at the floor price beside the debt.{" "}
            <Link href={polarisPaths(d).loans} className={INLINE_LINK}>
              See the loans
            </Link>
            .
          </li>
        </ul>

        <h2 className={H}>How Rails reads it</h2>
        <ul className={UL}>
          <li>The USDp and GOLDp Earn Pools: every deposit operation and its getters at the latest block.</li>
          <li>
            The Floor Loans contract, ReserveLoansManager: every loan opened, adjusted and closed, and the debt per
            share.
          </li>
          <li>The loan NFT: who holds each loan.</li>
          <li>The bonding curve&apos;s floorPrice(): fpETH in WETH.</li>
        </ul>
      </>
    );

    function Page() {
      return <ProtocolInfoShell session={d.session}>{intro}</ProtocolInfoShell>;
    }

    return {
      generateMetadata: () => metadata,
      Page,
    };
  });
