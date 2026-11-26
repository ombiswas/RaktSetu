import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  calculateUnitDelta,
  assertNonNegativeStock,
  computeDerivedStockFromLedger,
  isLowStock,
  NegativeStockError,
} from '../src/modules/inventory/domain/ledgerMath.js';
import { MongoInventoryRepository } from '../src/modules/inventory/inventory.repository.js';
import { InventoryService } from '../src/modules/inventory/inventory.service.js';
import { InventoryLedgerModel, InventoryStockModel } from '../src/modules/inventory/inventory.model.js';
import { BadRequestError } from '../src/common/errors/app-error.js';

describe('Inventory Module (Ledger Math & Stock Auditing)', () => {
  describe('Pure Ledger Math (ledgerMath.ts)', () => {
    it('calculates unit deltas properly for in, out, expired, and adjustment', () => {
      expect(calculateUnitDelta('in', 5)).toBe(5);
      expect(calculateUnitDelta('out', 3)).toBe(-3);
      expect(calculateUnitDelta('expired', 2)).toBe(-2);
      expect(calculateUnitDelta('adjustment', 4)).toBe(4);
      expect(calculateUnitDelta('adjustment', -3)).toBe(-3);
    });

    it('computes derived stock accurately from an arbitrary sequence of ledger items', () => {
      const ledger = [
        { movementType: 'in' as const, units: 10 },
        { movementType: 'out' as const, units: 3 },
        { movementType: 'expired' as const, units: 1 },
        { movementType: 'adjustment' as const, units: -2 },
        { movementType: 'in' as const, units: 5 },
      ];
      // 10 - 3 - 1 - 2 + 5 = 9
      expect(computeDerivedStockFromLedger(ledger)).toBe(9);
    });

    it('rejects negative stock transitions and throws NegativeStockError', () => {
      expect(() => {
        assertNonNegativeStock(4, -5, 'O+', 'prbc');
      }).toThrow(NegativeStockError);
    });

    it('identifies low-stock conditions against configurable threshold', () => {
      expect(isLowStock(5, 5)).toBe(true);
      expect(isLowStock(3, 5)).toBe(true);
      expect(isLowStock(6, 5)).toBe(false);
    });
  });

  describe('Inventory Repository & Service (Integration with MongoDB)', () => {
    let mongod: MongoMemoryServer;
    let repository: MongoInventoryRepository;
    let service: InventoryService;

    const dummyFacilityId = new mongoose.Types.ObjectId().toString();
    const dummyUserId = new mongoose.Types.ObjectId().toString();

    beforeAll(async () => {
      mongod = await MongoMemoryServer.create();
      await mongoose.connect(mongod.getUri());
      repository = new MongoInventoryRepository();
      service = new InventoryService(repository);
    });

    afterAll(async () => {
      await mongoose.disconnect();
      await mongod.stop();
    });

    beforeEach(async () => {
      await InventoryLedgerModel.deleteMany({});
      await InventoryStockModel.deleteMany({});
    });

    it('records receipts, disbursements, and discards with strict non-negative enforcement', async () => {
      // 1. Initial summary: all 32 combinations (8 groups x 4 components) are represented
      const initialSummary = await service.getInventorySummary(dummyFacilityId);
      expect(initialSummary.totalUnits).toBe(0);
      expect(initialSummary.stockGrid).toHaveLength(32);

      // 2. Add 10 units of O- PRBC ('in')
      const step1 = await service.recordMovement(dummyFacilityId, dummyUserId, {
        bloodGroup: 'O-',
        component: 'prbc',
        movementType: 'in',
        units: 10,
        batchNumber: 'BATCH-2026-001',
        notes: 'Donation drive reception',
      });
      expect(step1.currentStock).toBe(10);
      expect(step1.isLowStockAlert).toBe(false);

      // 3. Issue 4 units ('out') -> stock becomes 6
      const step2 = await service.recordMovement(dummyFacilityId, dummyUserId, {
        bloodGroup: 'O-',
        component: 'prbc',
        movementType: 'out',
        units: 4,
        referenceId: 'REQ-EMERG-001',
      });
      expect(step2.currentStock).toBe(6);
      expect(step2.isLowStockAlert).toBe(false);

      // 4. Discard 2 expired units ('expired') -> stock becomes 4 (triggers low stock threshold 5)
      const step3 = await service.recordMovement(dummyFacilityId, dummyUserId, {
        bloodGroup: 'O-',
        component: 'prbc',
        movementType: 'expired',
        units: 2,
        notes: 'Cold chain temperature excursion',
      });
      expect(step3.currentStock).toBe(4);
      expect(step3.isLowStockAlert).toBe(true); // 4 <= 5

      // 5. ATTEMPT NEGATIVE STOCK: Requesting 5 units when only 4 available must be rejected
      await expect(
        service.recordMovement(dummyFacilityId, dummyUserId, {
          bloodGroup: 'O-',
          component: 'prbc',
          movementType: 'out',
          units: 5,
        }),
      ).rejects.toThrow(BadRequestError);

      // Verify stock was NOT altered and remains 4
      const summaryAfterFailedOut = await service.getInventorySummary(dummyFacilityId);
      const oNegPrbc = summaryAfterFailedOut.stockGrid.find(
        (cell) => cell.bloodGroup === 'O-' && cell.component === 'prbc',
      );
      expect(oNegPrbc?.units).toBe(4);

      // 6. Auditable Reconciliation: Cached stock equals derived sum of ledger deltas
      const auditResult = await service.verifyLedgerAudit(dummyFacilityId, 'O-', 'prbc');
      expect(auditResult.reconciled).toBe(true);
      expect(auditResult.cachedUnits).toBe(4);
      expect(auditResult.derivedUnits).toBe(4);

      // 7. Pagination and date-range filters on ledger
      const ledgerHistory = await service.getLedgerHistory(dummyFacilityId, {
        page: 1,
        limit: 10,
        bloodGroup: 'O-',
      });
      expect(ledgerHistory.total).toBe(3);
      expect(ledgerHistory.entries).toHaveLength(3);
      expect(ledgerHistory.entries[0].movementType).toBe('expired');
      expect(ledgerHistory.entries[0].balanceAfter).toBe(4);
      expect(ledgerHistory.entries[1].balanceAfter).toBe(6);
      expect(ledgerHistory.entries[2].balanceAfter).toBe(10);
    });

    it('allows updating low-stock threshold per blood group and component', async () => {
      await service.recordMovement(dummyFacilityId, dummyUserId, {
        bloodGroup: 'AB+',
        component: 'platelets',
        movementType: 'in',
        units: 8,
      });

      // Default threshold is 5 (8 units -> not low)
      let summary = await service.getInventorySummary(dummyFacilityId);
      let cell = summary.stockGrid.find((c) => c.bloodGroup === 'AB+' && c.component === 'platelets');
      expect(cell?.isLowStock).toBe(false);

      // Increase threshold to 10 (8 units -> now low!)
      await service.setThreshold(dummyFacilityId, 'AB+', 'platelets', 10);

      summary = await service.getInventorySummary(dummyFacilityId);
      cell = summary.stockGrid.find((c) => c.bloodGroup === 'AB+' && c.component === 'platelets');
      expect(cell?.lowStockThreshold).toBe(10);
      expect(cell?.isLowStock).toBe(true);
    });
  });
});
