import type { BloodGroup } from '../../matching/domain/bloodGroups.js';

export type BloodComponent = 'whole_blood' | 'prbc' | 'platelets' | 'ffp';
export type InventoryMovementType = 'in' | 'out' | 'expired' | 'adjustment';

export const ALL_BLOOD_COMPONENTS: readonly BloodComponent[] = [
  'whole_blood',
  'prbc',
  'platelets',
  'ffp',
] as const;

export class NegativeStockError extends Error {
  constructor(bloodGroup: string, component: string, currentStock: number, requestedUnits: number) {
    super(
      `Cannot deduct ${requestedUnits} units from '${bloodGroup}' ${component}. Current available stock is only ${currentStock} units. Negative stock is strictly rejected.`,
    );
    this.name = 'NegativeStockError';
  }
}

export interface LedgerCalculationItem {
  movementType: InventoryMovementType;
  units: number;
}

/**
 * Pure function: Calculates signed unit delta for a given movement type.
 * - 'in': +units (blood received / donated)
 * - 'out': -units (transfused / dispatched)
 * - 'expired': -units (discarded / past shelf-life)
 * - 'adjustment': units can be positive or negative correction
 */
export function calculateUnitDelta(movementType: InventoryMovementType, units: number): number {
  switch (movementType) {
    case 'in':
      return Math.abs(units);
    case 'out':
    case 'expired':
      return -Math.abs(units);
    case 'adjustment':
      // For adjustment, units reflects the signed delta correction
      return units;
    default: {
      const _exhaustiveCheck: never = movementType;
      throw new Error(`Unsupported movement type: ${_exhaustiveCheck}`);
    }
  }
}

/**
 * Pure function: Validates that applying a delta to current stock does not result in negative inventory.
 */
export function assertNonNegativeStock(
  currentStock: number,
  delta: number,
  bloodGroup: BloodGroup,
  component: BloodComponent,
): number {
  const resultingStock = currentStock + delta;
  if (resultingStock < 0) {
    throw new NegativeStockError(bloodGroup, component, currentStock, Math.abs(delta));
  }
  return resultingStock;
}

/**
 * Pure function: Computes derived stock count from a sequence of ledger transactions.
 * Guarantees mathematical auditability.
 */
export function computeDerivedStockFromLedger(entries: LedgerCalculationItem[]): number {
  return entries.reduce((acc, entry) => {
    const delta = calculateUnitDelta(entry.movementType, entry.units);
    return acc + delta;
  }, 0);
}

/**
 * Pure function: Checks whether current stock is at or below the low-stock threshold.
 */
export function isLowStock(currentUnits: number, threshold: number): boolean {
  return currentUnits <= threshold;
}
