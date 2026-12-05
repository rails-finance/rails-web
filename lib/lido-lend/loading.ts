// rails-server answers every /api/lido-lend route 503 with the code
// LIDO_LEND_HISTORY_INCOMPLETE until the market's history is seeded. The pages show that as
// a plain "history still loading" state. Shared by the server reads and the
// listing's client fetch, so it imports nothing.

export const LIDO_LEND_INCOMPLETE = "LIDO_LEND_HISTORY_INCOMPLETE";

/** The history is still loading: the read answered 503 LIDO_LEND_HISTORY_INCOMPLETE. */
export class LidoLendHistoryLoading extends Error {
  constructor() {
    super("Lido Lend history is still loading");
    this.name = "LidoLendHistoryLoading";
  }
}

/** Whether a response is the 503 LIDO_LEND_HISTORY_INCOMPLETE answer. Reads the body. */
export async function isIncompleteAnswer(res: Response): Promise<boolean> {
  if (res.status !== 503) return false;
  try {
    const body = (await res.clone().json()) as { code?: string; error?: { code?: string } };
    return body.code === LIDO_LEND_INCOMPLETE || body.error?.code === LIDO_LEND_INCOMPLETE;
  } catch {
    return false;
  }
}

/** A read whose "history still loading" answer becomes null, with `onLoading`
 *  told; every other failure stays thrown, so it reaches the error boundary.
 *  (A 404 the reader treats as "no such record" is the reader's to turn into
 *  null, as readLidoLendMarketControls does.) */
export async function nullWhileLoading<T>(read: Promise<T>, onLoading: () => void): Promise<T | null> {
  try {
    return await read;
  } catch (err) {
    if (err instanceof LidoLendHistoryLoading) {
      onLoading();
      return null;
    }
    throw err;
  }
}
