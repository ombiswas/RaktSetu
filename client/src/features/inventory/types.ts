export type BloodGroup = 'O-' | 'O+' | 'B-' | 'B+' | 'A-' | 'A+' | 'AB-' | 'AB+';
export type BloodComponent = 'whole_blood' | 'prbc' | 'platelets' | 'ffp';
export type MovementType = 'in' | 'out' | 'expired' | 'adjustment';

export interface StockItem {
  bloodGroup: BloodGroup;
  component: BloodComponent;
  units: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  updatedAt: string;
}

export interface InventoryStockSummary {
  facilityId: string;
  totalUnits: number;
  lowStockCount: number;
  stock: StockItem[];
}

export interface MovementLedgerItem {
  _id: string;
  facilityId: string;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  movementType: MovementType;
  units: number;
  resultingUnits: number;
  referenceId?: string;
  notes?: string;
  actorId: string;
  createdAt: string;
}

export interface MovementLedgerResponse {
  items: MovementLedgerItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface RecordMovementPayload {
  bloodGroup: BloodGroup;
  component: BloodComponent;
  movementType: MovementType;
  units: number;
  referenceId?: string;
  notes?: string;
}
