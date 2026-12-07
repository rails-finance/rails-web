// Twitter's card points at the same render as og:image. `runtime`/`dynamic`
// are restated: Next reads them from this file by static analysis.
import Image from "./opengraph-image";

export { size, contentType, alt } from "./opengraph-image";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export default Image;
