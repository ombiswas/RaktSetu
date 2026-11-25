export type BloodGroup = 'O-' | 'O+' | 'B-' | 'B+' | 'A-' | 'A+' | 'AB-' | 'AB+';
export type BiologicalSex = 'male' | 'female' | 'other';

export interface DonationRecord {
  _id?: string;
  donationDate: string;
  units: number;
  facilityName?: string;
  notes?: string;
  loggedAt?: string;
}

export interface DonorProfile {
  _id: string;
  userId: string;
  fullName: string;
  phone: string;
  bloodGroup: BloodGroup;
  dateOfBirth: string;
  sex: BiologicalSex;
  weightKg: number;
  location: {
    type: 'Point';
    coordinates: [number, number]; // [lng, lat]
  };
  isAvailable: boolean;
  quietHours?: {
    start: string;
    end: string;
  };
  lastDonationDate?: string;
  temporaryDeferralUntil?: string;
  donationHistory: DonationRecord[];
  nextEligibleAt?: string;
  createdAt: string;
  updatedAt: string;
}
