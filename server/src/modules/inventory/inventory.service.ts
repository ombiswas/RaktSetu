import type { InventoryRepositoryPort, LedgerFilterOptions, PaginatedLedgerResult } from './inventory.repository.js';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';
import { ALL_BLOOD_GROUPS } from '../matching/domain/bloodGroups.js';
import {
  ALL_BLOOD_COMPONENTS,
  assertNonNegativeStock,
  calculateUnitDelta,
  isLowStock,
  NegativeStockError,
  type BloodComponent,
  type InventoryMovementType,
} from './domain/ledgerMath.js';
import { BadRequestError } from '../../common/errors/app-error.js';
import type { IInventoryLedger, IInventoryStock } from './inventory.model.js';

export interface RecordMovementDto {
  bloodGroup: BloodGroup;
  component: BloodComponent;
  movementType: InventoryMovementType;
  units: number;
  batchNumber?: string;
  expiryDate?: Date;
  referenceId?: string;
  notes?: string;
}

export interface StockGridCell {
  bloodGroup: BloodGroup;
  component: BloodComponent;
  units: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  updatedAt?: Date;
}

export interface InventorySummary {
  facilityId: string;
  totalUnits: number;
  lowStockCount: number;
  stockGrid: StockGridCell[];
}

export class InventoryService {
  constructor(private readonly inventoryRepository: InventoryRepositoryPort) {}

  async recordMovement(
    facilityId: string,
    userId: string,
    dto: RecordMovementDto,
  ): Promise<{
    ledgerEntry: IInventoryLedger;
    currentStock: number;
    isLowStockAlert: boolean;
  }> {
    if (!dto.units || dto.units === 0) {
      throw new BadRequestError('Movement units must be non-zero');
    }

    // 1. Fetch current stock
    const currentStockDoc = await this.inventoryRepository.getStockItem(
      facilityId,
      dto.bloodGroup,
      dto.component,
    );
    const currentUnits = currentStockDoc ? currentStockDoc.units : 0;
    const threshold = currentStockDoc ? currentStockDoc.lowStockThreshold : 5;

    // 2. Compute signed unit change
    const delta = calculateUnitDelta(dto.movementType, dto.units);

    // 3. Strict non-negative inventory assertion
    let resultingStock: number;
    try {
      resultingStock = assertNonNegativeStock(
        currentUnits,
        delta,
        dto.bloodGroup,
        dto.component,
      );
    } catch (err) {
      if (err instanceof NegativeStockError) {
        throw new BadRequestError(err.message);
      }
      throw err;
    }

    // 4. Record immutable ledger transaction
    const ledgerEntry = await this.inventoryRepository.createLedgerEntry({
      facilityId,
      bloodGroup: dto.bloodGroup,
      component: dto.component,
      movementType: dto.movementType,
      units: dto.units,
      balanceAfter: resultingStock,
      batchNumber: dto.batchNumber,
      expiryDate: dto.expiryDate,
      referenceId: dto.referenceId,
      notes: dto.notes,
      createdBy: userId,
    });

    // 5. Update derived stock balance
    await this.inventoryRepository.upsertStock(
      facilityId,
      dto.bloodGroup,
      dto.component,
      resultingStock,
      threshold,
    );

    const isLowStockAlert = isLowStock(resultingStock, threshold);

    return {
      ledgerEntry,
      currentStock: resultingStock,
      isLowStockAlert,
    };
  }

  async getInventorySummary(facilityId: string): Promise<InventorySummary> {
    const stockList = await this.inventoryRepository.getStockList(facilityId);

    // Build lookup map: `${bloodGroup}:${component}` -> stockDoc
    const stockMap = new Map<string, IInventoryStock>();
    for (const doc of stockList) {
      stockMap.set(`${doc.bloodGroup}:${doc.component}`, doc);
    }

    const grid: StockGridCell[] = [];
    let totalUnits = 0;
    let lowStockCount = 0;

    for (const bg of ALL_BLOOD_GROUPS) {
      for (const comp of ALL_BLOOD_COMPONENTS) {
        const key = `${bg}:${comp}`;
        const doc = stockMap.get(key);
        const units = doc ? doc.units : 0;
        const threshold = doc ? doc.lowStockThreshold : 5;
        const low = isLowStock(units, threshold);

        if (low) lowStockCount++;
        totalUnits += units;

        grid.push({
          bloodGroup: bg,
          component: comp,
          units,
          lowStockThreshold: threshold,
          isLowStock: low,
          updatedAt: doc?.updatedAt,
        });
      }
    }

    return {
      facilityId,
      totalUnits,
      lowStockCount,
      stockGrid: grid,
    };
  }

  async getLedgerHistory(
    facilityId: string,
    options: LedgerFilterOptions,
  ): Promise<PaginatedLedgerResult> {
    return this.inventoryRepository.findLedgerEntries(facilityId, options);
  }

  async setThreshold(
    facilityId: string,
    bloodGroup: BloodGroup,
    component: BloodComponent,
    threshold: number,
  ): Promise<IInventoryStock | null> {
    if (threshold < 0) {
      throw new BadRequestError('Low-stock threshold cannot be negative');
    }
    return this.inventoryRepository.updateThreshold(facilityId, bloodGroup, component, threshold);
  }

  async verifyLedgerAudit(
    facilityId: string,
    bloodGroup: BloodGroup,
    component: BloodComponent,
  ): Promise<{
    cachedUnits: number;
    derivedUnits: number;
    reconciled: boolean;
  }> {
    const stockDoc = await this.inventoryRepository.getStockItem(facilityId, bloodGroup, component);
    const cachedUnits = stockDoc ? stockDoc.units : 0;
    const derivedUnits = await this.inventoryRepository.computeDerivedStockFromLedger(
      facilityId,
      bloodGroup,
      component,
    );

    return {
      cachedUnits,
      derivedUnits,
      reconciled: cachedUnits === derivedUnits,
    };
  }
}
