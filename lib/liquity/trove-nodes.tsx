import { Fragment, type ReactNode } from "react";
import { troveText } from "@/lib/liquity/event-templates";

/** A string with each {name} replaced by the node given for it: linked and
 *  receipted values stand where the words put them. `what` names the
 *  string in the error a missing value throws. */
export function fillNodes(text: string, nodes: Record<string, ReactNode>, what: string): ReactNode {
  const parts = text.split(/\{([a-z_0-9]+)\}/);
  return parts.map((part, i) => {
    if (i % 2 === 0) return part === "" ? null : <Fragment key={i}>{part}</Fragment>;
    if (!(part in nodes)) throw new Error(`event prose: no value for {${part}} in ${what}`);
    return <Fragment key={i}>{nodes[part]}</Fragment>;
  });
}

/** A trove_words string with its values as nodes (`fillNodes`). */
export function troveNodes(id: string, nodes: Record<string, ReactNode>): ReactNode {
  return fillNodes(troveText(id), nodes, `trove_words.${id}`);
}
