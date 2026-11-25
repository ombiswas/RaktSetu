export interface HospitalProfile {
  _id: string;
  userId: string;
  name: string;
  registrationNumber: string;
  contactNumber: string;
  emergencyPhone: string;
  address: string;
  location: {
    type: 'Point';
    coordinates: [number, number]; // [lng, lat]
  };
  operatingHours?: string;
  createdAt: string;
  updatedAt: string;
}
