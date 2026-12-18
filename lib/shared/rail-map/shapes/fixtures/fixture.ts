// A shape page fixture (rails-ops standards/rail-map-shapes.md section 7,
// steps 3 and 4): a made-up wallet's facts in one shape, its words for the
// page, and the answer key the first-look check scores a cold read against
// (what the wallet holds, what it did, who else acted). Pure, and imports
// only types.

import type { RailShapeFacts } from "../types";

export interface RailShapeFixture {
  key: string;
  /** The page's heading for it ("CDP · Liquity V2"). */
  name: string;
  /** One line on what the fixture shows. */
  words: string;
  /** A made-up address. */
  address: string;
  facts: RailShapeFacts;
  answer: { holds: string[]; did: string[]; others: string[] };
}
