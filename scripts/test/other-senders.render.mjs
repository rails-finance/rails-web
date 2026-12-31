// The sentences other-senders.test.mjs reads: each family's, over rows and
// folders of every way a sender is known or not. Run through tsx.
const { aaveV3SendersText } = await import("@/lib/aave-v3/other-senders");
const { compoundSendersText } = await import("@/lib/compound/other-senders");
const { moonwellSendersText } = await import("@/lib/moonwell/other-senders");

const OWNER = `0x${"1".repeat(40)}`;
const BOT = `0x${"8".repeat(40)}`;
const OTHER = `0x${"9".repeat(40)}`;
/** A row of `protocol`: its kind, who sent it, and its log's party. */
const rows = (protocol, party, list) =>
  list.map(([eventType, txFrom, by], i) => ({
    id: String(i),
    protocol,
    wallet: OWNER,
    context: { protocol, data: { eventType, txFrom, [party]: by } },
  }));
const own = (kind, n) => Array.from({ length: n }, () => [kind, OWNER, OWNER]);
const by = (kind, who, n = 1) => Array.from({ length: n }, () => [kind, who, who]);
const scope = (totalEvents, folderMembers = 0) => ({ totalEvents, firstTimestamp: 1, folderMembers });
const folder = (count, external, kinds = ["supply"], other = 0) => ({
  count,
  other,
  counts: kinds.map((key) => ({ key, count })),
  actors: external == null ? null : { external, actors: external ? [{ address: BOT, count: external }] : [] },
});

/** The events before the rows: how many, of which kinds, and who else sent them (null: not split). */
const before = (totalEvents, external, kinds = ["supply"], who = BOT) => ({
  totalEvents,
  byAction: kinds.map((key) => ({ key, count: 1 })),
  actors: external == null ? null : { external, actors: external ? [{ address: who, count: external }] : [] },
});

const aave = (list, ...rest) => aaveV3SendersText(rows("aave-v3", "poolCaller", list), ...rest);
const compound = (list, ...rest) => compoundSendersText(rows("compound", "funder", list), ...rest);
const moonwell = (list, ...rest) => moonwellSendersText(rows("moonwell", "caller", list), ...rest);

process.stdout.write(
  JSON.stringify({
    aave: {
      none: aave(own("supply", 4)),
      only: aave(by("supply", BOT)),
      onlyFolder: aave([], scope(1, 1), [folder(1, 1)]),
      one: aave([...own("supply", 4), ...by("repay", BOT)]),
      oneSender: aave([...own("supply", 4), ...by("repay", BOT, 3)]),
      senders: aave([...own("supply", 4), ...by("repay", BOT, 2), ...by("supply", OTHER)]),
      safe: aave([["supply", BOT, OWNER], ...own("borrow", 2)]),
      liquidated: aave([...own("supply", 2), ...by("repay", BOT), ["liquidation"]]),
      sent: aave([...own("supply", 2), ...by("repay", BOT), ["transfer_out", OTHER]]),
      older: aave([...own("supply", 4), ...by("repay", BOT, 2)], scope(1206)),
      olderUncounted: aave(by("repay", BOT, 2), scope(null)),
      folder: aave(own("supply", 4), scope(14, 10), [folder(10, 3)]),
      before: aave(own("supply", 4), scope(9000), null, before(8996, 40)),
      beforeAndIn: aave([...own("supply", 4), ...by("repay", BOT, 3)], scope(9000), null, before(8993, 40)),
      beforeOther: aave(by("repay", BOT, 3), scope(9000), null, before(8997, 40, ["borrow"], OTHER)),
      beforeAndFolder: aave(own("supply", 4), scope(114, 10), [folder(10, 3)], before(100, 5)),
      beforeSent: aave(own("supply", 4), scope(9000), null, before(8996, 40, ["supply", "transfer_out"])),
      beforeUnsplit: aave(by("repay", BOT, 3), scope(9000), null, before(8997, null)),
      beforeNone: aave(own("supply", 4), scope(9000), null, before(8996, 0)),
      unsaid: aave([["supply"], ...by("repay", BOT, 2)]),
      swap: aave([["swap", BOT, OTHER], ...own("supply", 2)]),
      folderUnjudged: aave(by("repay", BOT, 2), scope(12, 10), [folder(10, null)]),
      folderSent: aave(by("repay", BOT, 2), scope(12, 10), [folder(10, 0, ["transfer_out"])]),
    },
    compound: {
      none: compound([["withdraw"], ["absorb_debt"], ...own("supply", 2)]),
      only: compound(by("supply", BOT)),
      one: compound([...own("supply", 2), ...by("supply", BOT)]),
      many: compound([...own("supply", 2), ...by("supply_collateral", BOT, 2)]),
      withdrew: compound([...own("supply", 2), ["withdraw"], ...by("supply", BOT)]),
      older: compound([...own("supply", 2), ...by("supply", BOT, 2)], scope(900)),
      before: compound(own("supply", 2), scope(900), null, before(898, 7, ["supply", "supply_collateral"])),
      beforeDrew: compound(own("supply", 2), scope(900), null, before(898, 7, ["supply", "withdraw"])),
      folder: compound([], scope(10, 10), [folder(10, 4, ["supply", "supply_collateral"])]),
      folderOther: compound([], scope(10, 10), [folder(10, 4, ["supply"], 2)]),
    },
    moonwell: {
      none: moonwell(own("mint", 3)),
      only: moonwell(by("mint", BOT)),
      liquidated: moonwell([...own("mint", 3), ...by("liquidation", BOT)]),
      one: moonwell([...own("mint", 3), ...by("repay", BOT)]),
      many: moonwell([...own("mint", 3), ...by("repay", BOT, 2)]),
      borrowed: moonwell([["borrow", BOT], ...by("repay", BOT, 2)]),
      older: moonwell([...own("mint", 3), ...by("repay", BOT, 2)], scope(2000)),
      before: moonwell(own("mint", 3), scope(2000), before(1997, 12, ["mint", "borrow", "liquidation"])),
      beforeUnsplit: moonwell(by("mint", BOT, 2), scope(2000), before(1998, null)),
      unread: moonwell([["redeem"], ...by("repay", BOT, 2)]),
    },
  }),
);
