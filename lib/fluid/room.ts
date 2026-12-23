/** How much more a Fluid position can borrow, in its debt leg; null where the
 *  oracle gives no price for a borrow. The vault checks a borrow at its
 *  oracle's operate price (`getExchangeRateOperate`) and a liquidation at its
 *  liquidate price: vaultT1 and vaultTypesCommon, coreModule, `operate()`, in
 *  Instadapp/fluid-contracts-public. */
export const fluidRoom = (r: {
  supply: number;
  borrow: number;
  collateralFactor: number;
  oraclePriceDebtPerCol: number | null;
}): number | null =>
  r.oraclePriceDebtPerCol == null
    ? null
    : Math.max(0, r.supply * r.oraclePriceDebtPerCol * r.collateralFactor - r.borrow);
