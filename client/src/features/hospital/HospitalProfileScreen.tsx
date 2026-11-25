import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2 } from 'lucide-react';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/ErrorState';
import { LocationPicker } from '../../components/map/LocationPicker';
import { useToast } from '../../components/ui/Toast';
import { http, ApiError } from '../../lib/http';
import type { HospitalProfile } from './types';

const hospitalSchema = z.object({
  name: z.string().min(2, 'Hospital name must be at least 2 characters'),
  registrationNumber: z.string().min(3, 'Registration / license number is required'),
  contactNumber: z.string().min(8, 'Primary contact number is required'),
  emergencyPhone: z.string().min(8, 'Emergency blood requisition phone is required'),
  address: z.string().min(5, 'Physical hospital address is required'),
  operatingHours: z.string().optional(),
  coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
});

type HospitalFormData = z.infer<typeof hospitalSchema>;

export const HospitalProfileScreen: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    data: profile,
    isLoading,
    error,
    refetch,
  } = useQuery<HospitalProfile | null, ApiError>({
    queryKey: ['hospital-profile'],
    queryFn: async () => {
      try {
        return await http.get<HospitalProfile>('/hospitals/me');
      } catch (err) {
        if (err instanceof ApiError && err.statusCode === 404) {
          return null;
        }
        throw err;
      }
    },
    retry: false,
  });

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<HospitalFormData>({
    resolver: zodResolver(hospitalSchema),
    values: profile
      ? {
          name: profile.name,
          registrationNumber: profile.registrationNumber,
          contactNumber: profile.contactNumber,
          emergencyPhone: profile.emergencyPhone,
          address: profile.address,
          operatingHours: profile.operatingHours ?? '24/7 Emergency Transfusion Desk',
          coordinates: profile.location.coordinates,
        }
      : {
          name: '',
          registrationNumber: '',
          contactNumber: '',
          emergencyPhone: '',
          address: '',
          operatingHours: '24/7 Emergency Transfusion Desk',
          coordinates: [77.209, 28.6139],
        },
    resetOptions: {
      keepDirtyValues: true, // Preserve entered data on re-render / error!
    },
  });

  const onSubmit = async (data: HospitalFormData) => {
    setApiError(null);

    const payload = {
      name: data.name,
      registrationNumber: data.registrationNumber,
      contactNumber: data.contactNumber,
      emergencyPhone: data.emergencyPhone,
      address: data.address,
      operatingHours: data.operatingHours || undefined,
      location: {
        type: 'Point' as const,
        coordinates: data.coordinates,
      },
    };

    try {
      let saved: HospitalProfile;
      if (profile) {
        saved = await http.put<HospitalProfile>('/hospitals/me', payload);
      } else {
        saved = await http.post<HospitalProfile>('/hospitals/profile', payload);
      }

      queryClient.setQueryData(['hospital-profile'], saved);
      toast({
        title: 'Profile Saved',
        description: 'Hospital credentials and facility details updated successfully.',
        type: 'success',
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError('Failed to save hospital profile. Please verify all entries.');
      }
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto space-y-6 py-4">
        <Skeleton className="h-20 w-full rounded-sm" />
        <Skeleton className="h-96 w-full rounded-sm" />
      </div>
    );
  }

  if (error && error.statusCode !== 404) {
    return (
      <div className="max-w-md mx-auto py-12">
        <ErrorState
          title="Failed to load hospital profile"
          message={error.message || 'An error occurred while fetching institutional records.'}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 py-4">
      {/* Header Banner */}
      <div className="bg-card border border-hairline rounded-sm p-6">
        <div className="flex items-center gap-3 mb-2">
          <Building2 className="w-5 h-5 text-crimson" />
          <h1 className="text-xl text-ink font-sans">
            {profile ? profile.name : 'Hospital Facility Registration'}
          </h1>
        </div>
        <p className="text-xs text-ink-muted">
          Institutional clinical facility profile for emergency blood requests and dispatch routing.
        </p>
      </div>

      {/* Main Form */}
      <div className="bg-card border border-hairline rounded-sm p-6">
        {apiError && (
          <div className="mb-6 p-3 bg-crimson/10 border border-crimson/30 rounded-sm">
            <p className="text-xs text-crimson font-mono">{apiError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Hospital / Facility Name" error={errors.name?.message} required>
              <Input
                placeholder="All India Institute of Medical Sciences"
                hasError={Boolean(errors.name)}
                {...register('name')}
              />
            </FormField>

            <FormField
              label="Registration / License Number"
              hint="State clinical establishment registry number"
              error={errors.registrationNumber?.message}
              required
            >
              <Input
                placeholder="REG-2024-ND-8941"
                disabled={Boolean(profile)} // License number locked after onboarding
                hasError={Boolean(errors.registrationNumber)}
                {...register('registrationNumber')}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Primary Contact Phone" error={errors.contactNumber?.message} required>
              <Input
                type="tel"
                placeholder="+91 11 26588500"
                hasError={Boolean(errors.contactNumber)}
                {...register('contactNumber')}
              />
            </FormField>

            <FormField
              label="24/7 Emergency Blood Hotline"
              hint="Direct contact for urgent donor coordination"
              error={errors.emergencyPhone?.message}
              required
            >
              <Input
                type="tel"
                placeholder="+91 11 26588700"
                hasError={Boolean(errors.emergencyPhone)}
                {...register('emergencyPhone')}
              />
            </FormField>
          </div>

          <FormField
            label="Facility Physical Address"
            hint="Street address including building/block"
            error={errors.address?.message}
            required
          >
            <Input
              placeholder="Sri Aurobindo Marg, Ansari Nagar East, New Delhi"
              hasError={Boolean(errors.address)}
              {...register('address')}
            />
          </FormField>

          <FormField
            label="Operating Hours"
            hint="Transfusion department operational hours"
            error={errors.operatingHours?.message}
          >
            <Input
              placeholder="24/7 Emergency Desk"
              hasError={Boolean(errors.operatingHours)}
              {...register('operatingHours')}
            />
          </FormField>

          <Controller
            name="coordinates"
            control={control}
            render={({ field }) => (
              <LocationPicker
                label="Facility Geographical Coordinates (Exact Gate / Drop-off)"
                value={field.value}
                onChange={(coords) => field.onChange(coords)}
                error={errors.coordinates?.message}
              />
            )}
          />

          <div className="pt-4 flex justify-end">
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              {profile ? 'Save Profile Changes' : 'Complete Hospital Registration'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
