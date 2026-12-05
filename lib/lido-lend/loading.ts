// rails-server answers every /api/lido-lend route 503 with the code
// `incomplete` until the market's history is seeded. The pages show that as
// a plain "history still loading" state. Shared by the server reads and the
// listing's client fetch, so it imports nothing.

export const LIDO_LEND_INCOMPLETE = "incomplete";

/** The history is still loading: the read answered 503 `incomplete`. */
export class LidoLendHistoryLoading extends Error {
  constructor() {
    super("Lido Lend history is still loading");
    this.name = "LidoLendHistoryLoading";
  }
}

/** Whether a response is the 503 `incomplete` answer. Reads the body. */
export async function isIncompleteAnswer(res: Response): Promise<boolean> {
  if (res.status !== 503) return false;
  try {
    const body = (await res.clone().json()) as { code?: string; error?: { code?: string } };
    return body.code === LIDO_LEND_INCOMPLETE || body.error?.code === LIDO_LEND_INCOMPLETE;
  } catch {
    return false;
  }
}
