import { describe, it, expect } from 'vitest';
import {
  ALL_BLOOD_GROUPS,
  canDonateTo,
  getCompatibleDonorGroups,
  getCompatibleRecipientGroups,
  type BloodGroup,
} from '../src/modules/matching/domain/bloodGroups.js';

describe('Blood Group RBC Compatibility (Exhaustive 64-Pair Test)', () => {
  // Expected RBC compatibility matrix [Donor, Recipient, ExpectedCanDonate]
  const EXPECTED_MATRIX: Record<BloodGroup, Record<BloodGroup, boolean>> = {
    'O-': {
      'O-': true,
      'O+': true,
      'B-': true,
      'B+': true,
      'A-': true,
      'A+': true,
      'AB-': true,
      'AB+': true,
    },
    'O+': {
      'O-': false,
      'O+': true,
      'B-': false,
      'B+': true,
      'A-': false,
      'A+': true,
      'AB-': false,
      'AB+': true,
    },
    'B-': {
      'O-': false,
      'O+': false,
      'B-': true,
      'B+': true,
      'A-': false,
      'A+': false,
      'AB-': true,
      'AB+': true,
    },
    'B+': {
      'O-': false,
      'O+': false,
      'B-': false,
      'B+': true,
      'A-': false,
      'A+': false,
      'AB-': false,
      'AB+': true,
    },
    'A-': {
      'O-': false,
      'O+': false,
      'B-': false,
      'B+': false,
      'A-': true,
      'A+': true,
      'AB-': true,
      'AB+': true,
    },
    'A+': {
      'O-': false,
      'O+': false,
      'B-': false,
      'B+': false,
      'A-': false,
      'A+': true,
      'AB-': false,
      'AB+': true,
    },
    'AB-': {
      'O-': false,
      'O+': false,
      'B-': false,
      'B+': false,
      'A-': false,
      'A+': false,
      'AB-': true,
      'AB+': true,
    },
    'AB+': {
      'O-': false,
      'O+': false,
      'B-': false,
      'B+': false,
      'A-': false,
      'A+': false,
      'AB-': false,
      'AB+': true,
    },
  };

  it('verifies all 64 donor-recipient combinations in a table-driven test', () => {
    let testedCount = 0;

    for (const donor of ALL_BLOOD_GROUPS) {
      for (const recipient of ALL_BLOOD_GROUPS) {
        const expected = EXPECTED_MATRIX[donor][recipient];
        const actual = canDonateTo(donor, recipient);

        expect(actual, `canDonateTo('${donor}', '${recipient}') should be ${expected}`).toBe(
          expected,
        );

        testedCount++;
      }
    }

    expect(testedCount).toBe(64);
  });

  it('O- is the universal RBC donor and can donate to all 8 groups', () => {
    const recipients = getCompatibleRecipientGroups('O-');
    expect(recipients).toHaveLength(8);
    expect([...recipients].sort()).toEqual([...ALL_BLOOD_GROUPS].sort());
  });

  it('AB+ is the universal RBC recipient and can receive from all 8 groups', () => {
    const donors = getCompatibleDonorGroups('AB+');
    expect(donors).toHaveLength(8);
    expect([...donors].sort()).toEqual([...ALL_BLOOD_GROUPS].sort());
  });

  it('AB+ can only donate RBCs to AB+', () => {
    const recipients = getCompatibleRecipientGroups('AB+');
    expect(recipients).toEqual(['AB+']);
  });

  it('O- can only receive RBCs from O-', () => {
    const donors = getCompatibleDonorGroups('O-');
    expect(donors).toEqual(['O-']);
  });
});
