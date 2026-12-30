// Run by scripts/test/polaris-peth-place-vias.test.mjs through tsx (the
// receipts import through `@/`): every places and valued receipt's via line,
// by builder, printed as JSON.
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import {
  pethCdpPlaceProv,
  pethCdpTotalProv,
  pethHeadProv,
  pethLoanPlaceProv,
  pethLoanTotalProv,
  pethLpProv,
  pethLpTotalProv,
  pethSpPlaceProv,
  pethSpTotalProv,
  pethValuedProv,
} from "@/lib/polaris/peth-provenance";

const B = "12";
const AT = { held: BigInt(3), spot: BigInt(2), floor: BigInt(1) };
const POOL = { lp: BigInt(1), supply: BigInt(2), pool: BigInt(3) };
const via = {
  pethHeld: pethHeadProv(POLARIS_2026_08, "pethHeld", B).via,
  fpethHeld: pethHeadProv(POLARIS_2026_08, "fpethHeld", B).via,
  vpethHeld: pethHeadProv(POLARIS_2026_08, "vpethHeld", B).via,
  svpethHeld: pethHeadProv(POLARIS_2026_08, "svpethHeld", B).via,
  svpethVpeth: pethHeadProv(POLARIS_2026_08, "svpethVpeth", B).via,
  pethSpot: pethValuedProv(POLARIS_2026_08, "pethSpot", B, AT).via,
  pethFloor: pethValuedProv(POLARIS_2026_08, "pethFloor", B, AT).via,
  fpethFloor: pethValuedProv(POLARIS_2026_08, "fpethFloor", B, AT).via,
  cdp: pethCdpPlaceProv(POLARIS_2026_08, "usdp", "1", B, "0x01").via,
  cdpTotal: pethCdpTotalProv(false, [], B).via,
  cdpTotalStored: pethCdpTotalProv(true, []).via,
  sp: pethSpPlaceProv(POLARIS_2026_08, "goldp", "2", B, "0x02").via,
  spTotal: pethSpTotalProv(false, [], B).via,
  spTotalStored: pethSpTotalProv(true, []).via,
  loan: pethLoanPlaceProv(POLARIS_2026_08, "3").via,
  loanTotal: pethLoanTotalProv(false, []).via,
  loanTotalStored: pethLoanTotalProv(true, []).via,
  lpTotal: pethLpTotalProv(B, []).via,
  lpCurve: pethLpProv(POLARIS_2026_08, "venue_curve_tripool", B, POOL).via,
  lpPolar: pethLpProv(POLARIS_2026_08, "venue_univ2_polar_peth", B, POOL).via,
  lpWeth: pethLpProv(POLARIS_2026_08, "venue_univ2_peth_weth", B, POOL).via,
};
const checks = {
  cdp: pethCdpPlaceProv(POLARIS_2026_08, "usdp", "1", B, "0x01").verify?.text,
  sp: pethSpPlaceProv(POLARIS_2026_08, "goldp", "2", B, "0x02").verify?.text,
};
process.stdout.write(JSON.stringify({ via, checks }));
