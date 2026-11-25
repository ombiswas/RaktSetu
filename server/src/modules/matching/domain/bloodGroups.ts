export type BloodGroup = 'O-' | 'O+' | 'B-' | 'B+' | 'A-' | 'A+' | 'AB-' | 'AB+';

export const ALL_BLOOD_GROUPS: readonly BloodGroup[] = [
  'O-',
  'O+',
  'B-',
  'B+',
  'A-',
  'A+',
  'AB-',
  'AB+',
] as const;

/**
 * Standard Red Blood Cell (RBC) compatibility table:
 * - O- is universal RBC donor (can donate to all groups)
 * - AB+ is universal RBC recipient (can receive from all groups)
 * - Rh- can donate to both Rh- and Rh+
 * - Rh+ can only donate to Rh+
 */
export const RBC_DONOR_COMPATIBILITY: Readonly<Record<BloodGroup, readonly BloodGroup[]>> = {
  'O-': ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'],
  'O+': ['O+', 'B+', 'A+', 'AB+'],
  'B-': ['B-', 'B+', 'AB-', 'AB+'],
  'B+': ['B+', 'AB+'],
  'A-': ['A-', 'A+', 'AB-', 'AB+'],
  'A+': ['A+', 'AB+'],
  'AB-': ['AB-', 'AB+'],
  'AB+': ['AB+'],
} as const;

/**
 * Pure function: Determines whether a donor with `donorGroup` can donate red blood cells
 * to a recipient with `recipientGroup`.
 */
export function canDonateTo(donorGroup: BloodGroup, recipientGroup: BloodGroup): boolean {
  const allowedRecipients = RBC_DONOR_COMPATIBILITY[donorGroup];
  return allowedRecipients.includes(recipientGroup);
}

/**
 * Pure function: Returns all blood groups that can receive RBCs from the given donor group.
 */
export function getCompatibleRecipientGroups(donorGroup: BloodGroup): readonly BloodGroup[] {
  return RBC_DONOR_COMPATIBILITY[donorGroup];
}

/**
 * Pure function: Returns all blood groups that can donate RBCs to the given recipient group.
 */
export function getCompatibleDonorGroups(recipientGroup: BloodGroup): readonly BloodGroup[] {
  return ALL_BLOOD_GROUPS.filter((donorGroup) => canDonateTo(donorGroup, recipientGroup));
}
