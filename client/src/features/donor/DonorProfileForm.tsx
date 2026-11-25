import React, { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Button } from '../../components/ui/Button';
import { LocationPicker } from '../../components/map/LocationPicker';
import { http, ApiError } from '../../lib/http';
import { useToast } from '../../components/ui/Toast';
import type { DonorProfile, BloodGroup, BiologicalSex } from './types';

const bloodGroups: BloodGroup[] = ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'];
const sexes: { value: BiologicalSex; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
];

const donorProfileSchema = z.object({
  fullName: z.string().min(2, 'Full name must be at least 2 characters'),
  phone: z.string().min(8, 'Phone number must be at least 8 digits'),
  bloodGroup: z.enum(['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+']),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please enter date as YYYY-MM-DD'),
  sex: z.enum(['male', 'female', 'other']),
  weightKg: z.number().min(30, 'Weight must be at least 30 kg'),
  coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  isAvailable: z.boolean(),
  hasQuietHours: z.boolean(),
  quietStart: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Format HH:mm')
    .optional()
    .or(z.literal('')),
  quietEnd: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Format HH:mm')
    .optional()
    .or(z.literal('')),
});

type DonorProfileFormData = z.infer<typeof donorProfileSchema>;

interface DonorProfileFormProps {
  existingProfile?: DonorProfile | null;
  onSaved: (profile: DonorProfile) => void;
}

export const DonorProfileForm: React.FC<DonorProfileFormProps> = ({ existingProfile, onSaved }) => {
  const { toast } = useToast();
  const [apiError, setApiError] = useState<string | null>(null);

  // Format existing date to YYYY-MM-DD if present
  const defaultDob = existingProfile?.dateOfBirth
    ? existingProfile.dateOfBirth.slice(0, 10)
    : '1995-01-01';

  const {
    register,
    handleSubmit,
    control,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<DonorProfileFormData>({
    resolver: zodResolver(donorProfileSchema),
    defaultValues: {
      fullName: existingProfile?.fullName ?? '',
      phone: existingProfile?.phone ?? '',
      bloodGroup: existingProfile?.bloodGroup ?? 'O+',
      dateOfBirth: defaultDob,
      sex: existingProfile?.sex ?? 'male',
      weightKg: existingProfile?.weightKg ?? 60,
      coordinates: existingProfile?.location?.coordinates ?? [77.209, 28.6139],
      isAvailable: existingProfile?.isAvailable ?? true,
      hasQuietHours: Boolean(existingProfile?.quietHours),
      quietStart: existingProfile?.quietHours?.start ?? '22:00',
      quietEnd: existingProfile?.quietHours?.end ?? '07:00',
    },
  });

  const hasQuietHours = watch('hasQuietHours');

  const onSubmit = async (data: DonorProfileFormData) => {
    setApiError(null);

    const payload = {
      fullName: data.fullName,
      phone: data.phone,
      bloodGroup: data.bloodGroup,
      dateOfBirth: data.dateOfBirth,
      sex: data.sex,
      weightKg: Number(data.weightKg),
      location: {
        type: 'Point' as const,
        coordinates: data.coordinates,
      },
      isAvailable: data.isAvailable,
      quietHours:
        data.hasQuietHours && data.quietStart && data.quietEnd
          ? { start: data.quietStart, end: data.quietEnd }
          : undefined,
    };

    try {
      let saved: DonorProfile;
      if (existingProfile) {
        // Update profile
        saved = await http.put<DonorProfile>('/donors/me', payload);
      } else {
        // Create initial profile
        saved = await http.post<DonorProfile>('/donors/profile', payload);
      }

      toast({
        title: 'Profile Updated',
        description: 'Your donor record has been successfully saved.',
        type: 'success',
      });
      onSaved(saved);
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError('Failed to save profile. Please check entered information.');
      }
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {apiError && (
        <div className="p-3 bg-crimson/10 border border-crimson/30 rounded-sm">
          <p className="text-xs text-crimson font-mono">{apiError}</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <FormField label="Full Legal Name" error={errors.fullName?.message} required>
          <Input
            placeholder="Jane Doe"
            hasError={Boolean(errors.fullName)}
            {...register('fullName')}
          />
        </FormField>

        <FormField label="Contact Phone" error={errors.phone?.message} required>
          <Input
            type="tel"
            placeholder="+91 9876543210"
            hasError={Boolean(errors.phone)}
            {...register('phone')}
          />
        </FormField>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <FormField label="Blood Group" error={errors.bloodGroup?.message} required>
          <Select {...register('bloodGroup')} hasError={Boolean(errors.bloodGroup)}>
            {bloodGroups.map((bg) => (
              <option key={bg} value={bg}>
                {bg}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Date of Birth" error={errors.dateOfBirth?.message} required>
          <Input type="date" hasError={Boolean(errors.dateOfBirth)} {...register('dateOfBirth')} />
        </FormField>

        <FormField label="Biological Sex" error={errors.sex?.message} required>
          <Select {...register('sex')} hasError={Boolean(errors.sex)}>
            {sexes.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </FormField>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <FormField
          label="Weight (kg)"
          hint="Minimum 45kg required by clinical donation standards"
          error={errors.weightKg?.message}
          required
        >
          <Input
            type="number"
            step="1"
            min="30"
            max="250"
            hasError={Boolean(errors.weightKg)}
            {...register('weightKg', { valueAsNumber: true })}
          />
        </FormField>

        <div className="flex flex-col justify-end">
          <label className="flex items-center gap-3 p-3 bg-canvas-soft border border-hairline rounded-sm cursor-pointer">
            <input
              type="checkbox"
              className="w-4 h-4 rounded-sm border-hairline text-crimson focus:ring-0 accent-crimson cursor-pointer"
              {...register('isAvailable')}
            />
            <div>
              <span className="font-mono text-xs uppercase tracking-wider text-ink block">
                Emergency Dispatch Availability
              </span>
              <span className="text-[11px] text-ink-muted block mt-0.5">
                Eligible to receive emergency blood match notifications
              </span>
            </div>
          </label>
        </div>
      </div>

      {/* Quiet Hours Configuration */}
      <div className="p-4 bg-canvas-soft border border-hairline rounded-sm space-y-3">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            className="w-4 h-4 rounded-sm border-hairline accent-crimson cursor-pointer"
            {...register('hasQuietHours')}
          />
          <span className="font-mono text-xs uppercase tracking-wider text-ink">
            Enable Quiet Hours (No non-critical notifications)
          </span>
        </label>

        {hasQuietHours && (
          <div className="grid grid-cols-2 gap-4 pt-2">
            <FormField label="Start Time (HH:mm)" error={errors.quietStart?.message}>
              <Input type="time" {...register('quietStart')} />
            </FormField>
            <FormField label="End Time (HH:mm)" error={errors.quietEnd?.message}>
              <Input type="time" {...register('quietEnd')} />
            </FormField>
          </div>
        )}
      </div>

      {/* Map Location Picker */}
      <Controller
        name="coordinates"
        control={control}
        render={({ field }) => (
          <LocationPicker
            label="Home / Base Location (For Proximity Matching)"
            value={field.value}
            onChange={(coords) => field.onChange(coords)}
            error={errors.coordinates?.message}
          />
        )}
      />

      <div className="pt-2 flex justify-end">
        <Button type="submit" variant="primary" isLoading={isSubmitting}>
          {existingProfile ? 'Update Donor Profile' : 'Complete Donor Registration'}
        </Button>
      </div>
    </form>
  );
};
