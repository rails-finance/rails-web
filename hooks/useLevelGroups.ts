"use client";

// A page's liquidation price reads, asked in groups (lib/shared/level-reads.ts):
// started by its caller's groups, asked again for what was missed by "Try
// again", and told to the button's place as they come.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  daysOf,
  fewestGroups,
  noneUnread,
  readGroups,
  type GroupedReads,
  type LevelReads,
} from "@/lib/shared/level-reads";

/** What the groups answered, once every pick has been asked for. */
export interface LevelGroups<P, R> {
  reads: { pick: P; read: R }[];
  missed: P[];
  /** The missed ones no press can fill. */
  final: ReadonlySet<P>;
}

/** `key` names the reads and every pick in `groups`; a null `f` asks for
 *  nothing. `stands` names what an earlier answer must share with this one to
 *  be kept while the new picks are read; unset, `key`. */
export function useLevelGroups<P extends { blockNumber: number; timestamp: number }, R>(
  f: GroupedReads<P, R> | null,
  groups: () => P[][],
  key: string,
  told: LevelReads,
  stands: string = key,
): LevelGroups<P, R> | null {
  const [result, setResult] = useState<(LevelGroups<P, R> & { stands: string }) | null>(null);
  // "Try again" pressed on these reads, how often.
  const [pressed, setPressed] = useState({ on: "", times: 0 });
  const round = pressed.on === stands ? pressed.times : 0;
  const again = useCallback(
    () => setPressed((was) => ({ on: stands, times: was.on === stands ? was.times + 1 : 1 })),
    [stands],
  );
  // By name, for these reads: the picks no press can fill, and those answered
  // to no use the last time they were asked for.
  const past = useRef({ on: "", final: new Set<string>(), unusable: new Set<string>() });
  useEffect(() => {
    told.again = again;
  }, [told, again]);
  const asks = f != null;
  // A request under way ends with the page, or with other reads asked for in its
  // place. A pick joining these reads lets it finish.
  const stop = useRef<AbortController | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    stop.current = ac;
    return () => ac.abort();
  }, [asks, stands, round]);
  useEffect(() => {
    if (!f) return;
    const cut = groups();
    const all = cut.flat();
    if (all.length === 0) return;
    let live = true;
    if (past.current.on !== stands) past.current = { on: stands, final: new Set(), unusable: new Set() };
    const { final, unusable } = past.current;
    // "Try again" counts the days it asks for.
    const asked = round > 0 ? all.filter((p) => f.held(p) == null && !final.has(f.name(p))) : all;
    const days = daysOf(asked);
    const start = setTimeout(async () => {
      const unread = noneUnread<P>();
      const got = await readGroups(
        round > 0 ? fewestGroups(asked, f) : cut,
        f,
        () => live,
        (done) => {
          if (live) told.set({ reading: { done: days - daysOf(asked.filter((p) => !done.has(p))), days } });
        },
        unread,
        stop.current?.signal,
      );
      if (!live) return;
      for (const p of unread.refused) final.add(f.name(p));
      for (const p of asked) {
        const name = f.name(p);
        if (!unread.unusable.has(p)) unusable.delete(name);
        else if (round > 0 && unusable.has(name)) final.add(name);
        else unusable.add(name);
      }
      const reads: { pick: P; read: R }[] = [];
      const missed: P[] = [];
      for (const pick of [...all].sort((a, b) => a.blockNumber - b.blockNumber)) {
        const read = got.get(pick) ?? f.held(pick);
        if (read != null) reads.push({ pick, read });
        else missed.push(pick);
      }
      told.set({ reading: null });
      setResult({ stands, reads, missed, final: new Set(missed.filter((p) => final.has(f.name(p)))) });
    });
    return () => {
      live = false;
      clearTimeout(start);
      told.set({ reading: null });
    };
    // `key` names the reader and every pick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asks, key, round]);
  return f && result?.stands === stands ? result : null;
}
