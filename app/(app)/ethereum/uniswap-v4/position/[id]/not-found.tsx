// The 404 body for a position that is not there (components/protocol/uniswap/uniswap-not-found.tsx).
import { UniswapNotFound } from "@/components/protocol/uniswap/uniswap-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function UniswapV4PositionNotFound() {
  return <UniswapNotFound version="v4" />;
}
