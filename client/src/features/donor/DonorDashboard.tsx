import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { http, ApiError } from '../../lib/http';
import { DonorProfileForm } from './DonorProfileForm';
import { NextEligibleDateCard } from './NextEligibleDateCard';
import { DonationHistoryList } from './DonationHistoryList';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/ErrorState';
import type { DonorProfile } from './types';

export const DonorDashboard: React.FC = () => {
  const queryClient = useQueryClient();

  const {
    data: profile,
    isLoading,
    error,
    refetch,
  } = useQuery<DonorProfile | null, ApiError>({
    queryKey: ['donor-profile'],
    queryFn: async () => {
      try {
        return await http.get<DonorProfile>('/donors/me');
      } catch (err) {
        if (err instanceof ApiError && err.statusCode === 404) {
          // Profile has not yet been initialized
          return null;
        }
        throw err;
      }
    },
    retry: false,
  });

  const handleProfileSaved = (saved: DonorProfile) => {
    queryClient.setQueryData(['donor-profile'], saved);
  };

  const handleDonationLogged = () => {
    void queryClient.invalidateQueries({ queryKey: ['donor-profile'] });
  };

  if (isLoading) {
    return (
      <div className="space-y-6 max-w-5xl mx-auto py-4">
        <Skeleton className="h-28 w-full rounded-sm" />
        <Skeleton className="h-64 w-full rounded-sm" />
        <Skeleton className="h-48 w-full rounded-sm" />
      </div>
    );
  }

  if (error && error.statusCode !== 404) {
    return (
      <div className="max-w-md mx-auto py-12">
        <ErrorState
          title="Unable to load donor record"
          message={error.message || 'An error occurred while fetching your donor information.'}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  // Profile onboarding state
  if (!profile) {
    return (
      <div className="max-w-2xl mx-auto py-4">
        <div className="bg-card border border-hairline rounded-sm p-6 mb-6">
          <p className="font-mono text-xs uppercase tracking-wider text-crimson mb-1">
            New Registration
          </p>
          <h1 className="text-xl text-ink font-sans">Donor Clinical Onboarding</h1>
          <p className="text-xs text-ink-muted mt-1 leading-relaxed">
            Please register your verified blood group, weight, and geographical availability to be
            matched during emergency transfusions.
          </p>
        </div>

        <div className="bg-card border border-hairline rounded-sm p-6">
          <DonorProfileForm existingProfile={null} onSaved={handleProfileSaved} />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 py-4">
      {/* Overview Metric Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Blood Group Display Card */}
        <div className="bg-card border border-hairline rounded-sm p-5 flex flex-col justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-ink-muted mb-2">
              Registered Group
            </p>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-mono text-crimson font-normal">
                {profile.bloodGroup}
              </span>
              <span className="text-xs font-mono uppercase text-ink-muted">
                {profile.sex} · {profile.weightKg} kg
              </span>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-hairline flex items-center justify-between text-xs font-mono">
            <span className="text-ink-muted">COORDINATES</span>
            <span className="text-ink">
              [{profile.location.coordinates[0].toFixed(2)},{' '}
              {profile.location.coordinates[1].toFixed(2)}]
            </span>
          </div>
        </div>

        {/* Eligibility Date Card (2 cols on md) */}
        <div className="md:col-span-2">
          <NextEligibleDateCard profile={profile} />
        </div>
      </div>

      {/* Main Profile Edit Form */}
      <div className="bg-card border border-hairline rounded-sm p-6">
        <div className="mb-6">
          <p className="font-mono text-xs uppercase tracking-wider text-ink-muted mb-1">
            Account & Preferences
          </p>
          <h2 className="text-base text-ink font-sans">Donor Profile Information</h2>
        </div>
        <DonorProfileForm existingProfile={profile} onSaved={handleProfileSaved} />
      </div>

      {/* Donation History Table */}
      <DonationHistoryList
        history={profile.donationHistory ?? []}
        onDonationLogged={handleDonationLogged}
      />
    </div>
  );
};
