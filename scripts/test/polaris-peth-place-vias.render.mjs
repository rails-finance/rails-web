// Run by scripts/test/polaris-peth-place-vias.test.mjs through tsx (the
// receipts import through `@/`): every places and valued receipt's via line,
// by builder, printed as JSON.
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
const via = {
  pethHeld: pethHeadProv("pethHeld", B).via,
  fpethHeld: pethHeadProv("fpethHeld", B).via,
  vpethHeld: pethHeadProv("vpethHeld", B).via,
  svpethHeld: pethHeadProv("svpethHeld", B).via,
  svpethVpeth: pethHeadProv("svpethVpeth", B).via,
  pethSpot: pethValuedProv("pethSpot", B).via,
  pethFloor: pethValuedProv("pethFloor", B).via,
  fpethFloor: pethValuedProv("fpethFloor", B).via,
  cdp: pethCdpPlaceProv("usdp", "1", B, "0x01").via,
  cdpTotal: pethCdpTotalProv(false, B).via,
  cdpTotalStored: pethCdpTotalProv(true).via,
  sp: pethSpPlaceProv("goldp", "2", B, "0x02").via,
  spTotal: pethSpTotalProv(false, B).via,
  spTotalStored: pethSpTotalProv(true).via,
  loan: pethLoanPlaceProv("3").via,
  loanTotal: pethLoanTotalProv(false).via,
  loanTotalStored: pethLoanTotalProv(true).via,
  lpTotal: pethLpTotalProv(B).via,
  lpCurve: pethLpProv("venue_curve_tripool", B).via,
  lpPolar: pethLpProv("venue_univ2_polar_peth", B).via,
  lpWeth: pethLpProv("venue_univ2_peth_weth", B).via,
};
const checks = {
  cdp: pethCdpPlaceProv("usdp", "1", B, "0x01").verify?.text,
  sp: pethSpPlaceProv("goldp", "2", B, "0x02").verify?.text,
};
process.stdout.write(JSON.stringify({ via, checks }));
