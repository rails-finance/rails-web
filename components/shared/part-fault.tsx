"use client";

// The boundary round one part of a page: where drawing the part throws, its
// place says so and the rest of the page stands. It draws the part again once
// something in `on` changes (another event, new data) or, with `retry`, on the
// reader's press. `on` names data, never the children: a fault that drew itself
// again on each render of the page could go round for good.
//
// On the server a throw goes to the nearest <Suspense>, and the browser draws
// what is in it, where these boundaries stand (position-page.tsx has it).

import { Component, type ReactNode } from "react";
import { TryAgain } from "@/components/shared/try-again";

/** What stands in a part's place. */
export const PART_FAULT = "This part could not be shown.";

/** `again` draws the part again, where that can work. */
export interface PartFaultState {
  again?: () => void;
}

export interface PartFaultProps {
  /** The part's name in the console. */
  part: string;
  /** The event's transaction, for the console. */
  tx?: string | null;
  on: readonly unknown[];
  /** Drawing it again over the same data can work, as a chart's canvas can:
   *  the button stands until a press has failed. */
  retry?: boolean;
  /** Told as the part fails, and with null once it is drawn again or goes. */
  onFault?: (fault: PartFaultState | null) => void;
  /** What stands in its place; unset, the line. */
  fallback?: (fault: PartFaultState) => ReactNode;
  children: ReactNode;
}

interface State {
  failed: boolean;
  /** The reader has pressed Try again over this data. */
  tried: boolean;
  on: readonly unknown[];
}

export class PartFault extends Component<PartFaultProps, State> {
  state: State = { failed: false, tried: false, on: this.props.on };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps({ on }: PartFaultProps, was: State): Partial<State> | null {
    if (on.length === was.on.length && on.every((v, i) => Object.is(v, was.on[i]))) return null;
    return { failed: false, tried: false, on };
  }

  componentDidMount() {
    if (this.state.failed) this.props.onFault?.(this.fault());
  }

  componentDidUpdate(_: PartFaultProps, was: State) {
    const { failed, tried } = this.state;
    if (failed !== was.failed || (failed && tried !== was.tried)) this.props.onFault?.(failed ? this.fault() : null);
  }

  componentWillUnmount() {
    if (this.state.failed) this.props.onFault?.(null);
  }

  componentDidCatch(error: unknown) {
    const { part, tx } = this.props;
    console.error(`${PART_FAULT} ${part}${tx ? `, transaction ${tx}` : ""}:`, error);
  }

  again = () => this.setState({ failed: false, tried: true });

  fault(): PartFaultState {
    return this.props.retry && !this.state.tried ? { again: this.again } : {};
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const fault = this.fault();
    return this.props.fallback ? this.props.fallback(fault) : <PartFaultLine {...fault} />;
  }
}

export function PartFaultLine({ again, className = "py-6" }: PartFaultState & { className?: string }) {
  return (
    <p className={`${className} text-sm text-rb-500`} data-part-fault="" data-prov-exempt="">
      {again ? <TryAgain ask={again}>{PART_FAULT}</TryAgain> : PART_FAULT}
    </p>
  );
}

/** Among the timeline's rows: the line stands over the spine. */
export const listFault = () => <PartFaultLine className="relative bg-[var(--spine-ground,var(--background))] py-6" />;
