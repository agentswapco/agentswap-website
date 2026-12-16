/* Slippage arithmetic in percent and basis points.
 * Exports: minimumReceived, slippagePercent, percentToBps, bpsToPercent. Dependencies: none. */
// @ts-check

const BPS_PER_PERCENT = 100;

/** @param {number} expected @param {number} tolerancePercent @returns {number | null} */
export function minimumReceived(expected, tolerancePercent) {
  if (tolerancePercent < 0 || tolerancePercent > 100) return null;
  return expected * (1 - tolerancePercent / 100);
}

/** Positive when less arrived than expected. @param {number} expected @param {number} received @returns {number | null} */
export function slippagePercent(expected, received) {
  return expected > 0 ? ((expected - received) / expected) * 100 : null;
}

/** @param {number} percent */
export const percentToBps = (percent) => percent * BPS_PER_PERCENT;
/** @param {number} bps */
export const bpsToPercent = (bps) => bps / BPS_PER_PERCENT;
