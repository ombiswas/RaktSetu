import mongoose from 'mongoose';
import { hash, Algorithm } from '@node-rs/argon2';
import { validateEnv } from '../src/config/env.js';
import { UserModel, type UserRole, type UserStatus } from '../src/modules/users/user.model.js';
import { HospitalModel } from '../src/modules/hospitals/hospital.model.js';
import { DonorModel } from '../src/modules/donors/donor.model.js';
import type { BloodGroup } from '../src/modules/matching/domain/bloodGroups.js';
import { ensureDatabaseIndexes } from '../src/db/ensure-indexes.js';

const FIRST_NAMES = [
  'Aarav', 'Aditi', 'Amit', 'Ananya', 'Arjun', 'Bhavna', 'Chetan', 'Deepak',
  'Divya', 'Gaurav', 'Harish', 'Isha', 'Karan', 'Kavita', 'Manish', 'Neha',
  'Nitin', 'Pooja', 'Pradeep', 'Priya', 'Rahul', 'Ritu', 'Rohit', 'Sakshi',
  'Sameer', 'Shreya', 'Siddharth', 'Sneha', 'Sunil', 'Swati', 'Tarun', 'Vikas',
];

const LAST_NAMES = [
  'Sharma', 'Verma', 'Rawat', 'Negi', 'Bhatt', 'Joshi', 'Chauhan', 'Pandey',
  'Bisht', 'Kumar', 'Singh', 'Gupta', 'Patel', 'Nautiyal', 'Thakur', 'Kandari',
];

const BLOOD_GROUPS: BloodGroup[] = ['O+', 'O+', 'O+', 'B+', 'B+', 'A+', 'A+', 'AB+', 'O-', 'A-', 'B-', 'AB-'];

// Center clusters in Dehradun [longitude, latitude]
const DEHRADUN_CLUSTERS = [
  { name: 'Clock Tower / Paltan Bazaar', lng: 78.041, lat: 30.324, radiusDeg: 0.015 },
  { name: 'Rajpur Road / Jakhan', lng: 78.067, lat: 30.360, radiusDeg: 0.02 },
  { name: 'Patel Nagar / Saharanpur Rd', lng: 78.018, lat: 30.305, radiusDeg: 0.02 },
  { name: 'Clement Town / Subhash Nagar', lng: 78.006, lat: 30.268, radiusDeg: 0.025 },
  { name: 'Prem Nagar / Chakrata Road', lng: 77.962, lat: 30.341, radiusDeg: 0.025 },
  { name: 'Raipur / Sahastradhara Road', lng: 78.086, lat: 30.334, radiusDeg: 0.02 },
  { name: 'Doiwala / Rishikesh Highway', lng: 78.140, lat: 30.180, radiusDeg: 0.03 },
  { name: 'Rishikesh Town / AIIMS', lng: 78.288, lat: 30.080, radiusDeg: 0.02 },
];

export async function seedDatabase(): Promise<void> {
  const env = validateEnv();
  console.log('[Seed] Connecting to MongoDB...');
  await mongoose.connect(env.MONGO_URI);
  console.log('[Seed] Connected. Ensuring indexes exist...');
  await ensureDatabaseIndexes();

  const sharedPasswordHash = await hash('DemoPassword@2026', {
    algorithm: Algorithm.Argon2id,
  });

  const adminPasswordHash = await hash('Admin@RaktSetu2026!', {
    algorithm: Algorithm.Argon2id,
  });

  // 1. Seed Admin User
  console.log('[Seed] Seeding Admin User (admin@raktsetu.org)...');
  await UserModel.findOneAndUpdate(
    { email: 'admin@raktsetu.org' },
    {
      $set: {
        passwordHash: adminPasswordHash,
        role: 'admin' as UserRole,
        status: 'active' as UserStatus,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  // 2. Seed Sample Hospitals
  console.log('[Seed] Seeding Sample Hospitals in Dehradun...');
  const sampleHospitals = [
    {
      email: 'doon.hospital@demo.raktsetu.org',
      name: 'Doon Government Medical College & Hospital',
      registrationNumber: 'UK-DDN-HOSP-001',
      contactNumber: '+91-135-2726020',
      emergencyPhone: '+91-135-2726021',
      address: 'Patel Nagar, Dehradun, Uttarakhand 248001',
      location: { type: 'Point' as const, coordinates: [78.0322, 30.3165] as [number, number] },
      operatingHours: '24/7 Emergency Transfusion Unit',
    },
    {
      email: 'max.dehradun@demo.raktsetu.org',
      name: 'Max Super Speciality Hospital Dehradun',
      registrationNumber: 'UK-DDN-HOSP-002',
      contactNumber: '+91-135-7193000',
      emergencyPhone: '+91-135-7193001',
      address: 'Malsi, Mussoorie Diversion Road, Dehradun, Uttarakhand 248003',
      location: { type: 'Point' as const, coordinates: [78.0754, 30.3666] as [number, number] },
      operatingHours: '24/7 Trauma & Blood Center',
    },
    {
      email: 'aiims.rishikesh@demo.raktsetu.org',
      name: 'AIIMS Rishikesh Department of Transfusion Medicine',
      registrationNumber: 'UK-RSH-HOSP-003',
      contactNumber: '+91-135-2462929',
      emergencyPhone: '+91-135-2462930',
      address: 'Virbhadra Road, Rishikesh, Uttarakhand 249203',
      location: { type: 'Point' as const, coordinates: [78.2878, 30.0768] as [number, number] },
      operatingHours: '24/7 Apex Trauma Transfusion Unit',
    },
    {
      email: 'smi.hospital@demo.raktsetu.org',
      name: 'Shri Mahant Indiresh Hospital & Medical College',
      registrationNumber: 'UK-DDN-HOSP-004',
      contactNumber: '+91-135-6672400',
      emergencyPhone: '+91-135-6672401',
      address: 'Patel Nagar, Dehradun, Uttarakhand 248001',
      location: { type: 'Point' as const, coordinates: [78.0264, 30.3142] as [number, number] },
      operatingHours: '24/7 Blood Bank & Transfusion Services',
    },
  ];

  for (const h of sampleHospitals) {
    const user = await UserModel.findOneAndUpdate(
      { email: h.email },
      {
        $set: {
          passwordHash: sharedPasswordHash,
          role: 'hospital' as UserRole,
          status: 'active' as UserStatus,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    await HospitalModel.findOneAndUpdate(
      { userId: user._id },
      {
        $set: {
          name: h.name,
          registrationNumber: h.registrationNumber,
          contactNumber: h.contactNumber,
          emergencyPhone: h.emergencyPhone,
          address: h.address,
          location: h.location,
          operatingHours: h.operatingHours,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }

  // 3. Seed 250 Demo Donors Around Dehradun
  const TOTAL_DONORS = 250;
  console.log(`[Seed] Seeding ${TOTAL_DONORS} demo donors across Dehradun...`);

  const now = new Date();

  for (let i = 1; i <= TOTAL_DONORS; i++) {
    const paddedIndex = i.toString().padStart(3, '0');
    const email = `demo.donor.${paddedIndex}@demo.raktsetu.org`;
    const phone = `+91-999-DEMO-${paddedIndex.padStart(4, '0')}`;

    const firstName = FIRST_NAMES[i % FIRST_NAMES.length];
    const lastName = LAST_NAMES[(i * 3) % LAST_NAMES.length];
    const fullName = `${firstName} ${lastName} (Demo)`;

    const bloodGroup = BLOOD_GROUPS[i % BLOOD_GROUPS.length];
    const sex = i % 2 === 0 ? 'male' : 'female';
    const weightKg = 52 + ((i * 7) % 36); // 52 to 87 kg

    // Pick a cluster
    const cluster = DEHRADUN_CLUSTERS[i % DEHRADUN_CLUSTERS.length];
    // Add jitter within cluster radius
    const angle = (i * 137.5) * (Math.PI / 180); // golden angle distribution
    const r = ((i % 10) / 10) * cluster.radiusDeg;
    const lng = Number((cluster.lng + r * Math.cos(angle)).toFixed(6));
    const lat = Number((cluster.lat + r * Math.sin(angle)).toFixed(6));

    // Age between 20 and 48
    const birthYear = 2004 - (i % 28);
    const dateOfBirth = new Date(birthYear, (i % 12), ((i * 3) % 28) + 1);

    // Donation history
    const pastDonationsCount = i % 5;
    const donationHistory = [];
    let lastDonationDate: Date | undefined;
    let nextEligibleAt: Date | undefined;

    if (pastDonationsCount > 0) {
      const daysAgo = 30 + ((i * 17) % 300); // 30 to 330 days ago
      lastDonationDate = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
      const deferralDays = sex === 'male' ? 90 : 120;
      nextEligibleAt = new Date(lastDonationDate.getTime() + deferralDays * 24 * 60 * 60 * 1000);

      donationHistory.push({
        donationDate: lastDonationDate,
        units: 1,
        facilityName: 'Doon Government Hospital Blood Bank',
        notes: 'Voluntary demo donation',
      });
    }

    const isAvailable = i % 10 !== 0; // 90% available

    const user = await UserModel.findOneAndUpdate(
      { email },
      {
        $set: {
          passwordHash: sharedPasswordHash,
          role: 'donor' as UserRole,
          status: 'active' as UserStatus,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    await DonorModel.findOneAndUpdate(
      { userId: user._id },
      {
        $set: {
          fullName,
          phone,
          bloodGroup,
          dateOfBirth,
          sex,
          weightKg,
          location: {
            type: 'Point',
            coordinates: [lng, lat],
          },
          isAvailable,
          donationHistory,
          lastDonationDate,
          nextEligibleAt,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }

  console.log('[Seed] Seeding completed successfully!');
  console.log('================================================================');
  console.log('Admin account:   admin@raktsetu.org / Admin@RaktSetu2026!');
  console.log('Sample hospital: doon.hospital@demo.raktsetu.org / DemoPassword@2026');
  console.log(`Demo donors:     250 donors (demo.donor.001@demo.raktsetu.org to 250)`);
  console.log('================================================================');
}

// Standalone execution
if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  seedDatabase()
    .then(async () => {
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[Seed] Error during database seeding:', err);
      await mongoose.disconnect();
      process.exit(1);
    });
}
