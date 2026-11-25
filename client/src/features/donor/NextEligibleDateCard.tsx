import React from 'react';
import { Clock } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import type { DonorProfile } from './types';

interface NextEligibleDateCardProps {
  profile: DonorProfile;
}

export const NextEligibleDateCard: React.FC<NextEligibleDateCardProps> = ({ profile }) => {
  const now = new Date();
  const nextDate = profile.nextEligibleAt ? new Date(profile.nextEligibleAt) : null;
  const isDateEligible = !nextDate || nextDate <= now;
  const isFullyAvailable = profile.isAvailable && isDateEligible;

  // Format date plainly (e.g., "24 Oct 2026")
  const formattedNextDate = nextDate
    ? nextDate.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'Immediately eligible';

  return (
    <div className="bg-card border border-hairline rounded-sm p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-3">
          <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">
            Eligibility Status
          </p>
          <Badge variant={isFullyAvailable ? 'success' : 'default'}>
            {isFullyAvailable ? 'DISPATCH READY' : 'CURRENTLY DEFERRED'}
          </Badge>
        </div>

        <div className="flex items-baseline gap-2 mb-1">
          <span className="text-2xl font-sans text-ink">{formattedNextDate}</span>
        </div>

        <p className="text-xs text-ink-muted">
          {isDateEligible
            ? 'Medical interval requirements met for whole blood donation.'
            : 'Subject to mandatory medical waiting interval between donations.'}
        </p>
      </div>

      <div className="mt-4 pt-4 border-t border-hairline grid grid-cols-2 gap-3 text-xs">
        <div>
          <span className="font-mono text-[10px] uppercase text-ink-muted block">Availability</span>
          <span className="text-ink flex items-center gap-1.5 mt-0.5">
            <span
              className={`w-2 h-2 rounded-full ${
                profile.isAvailable ? 'bg-emerald-400' : 'bg-ink-muted'
              }`}
            />
            {profile.isAvailable ? 'Active for alerts' : 'Paused by donor'}
          </span>
        </div>

        <div>
          <span className="font-mono text-[10px] uppercase text-ink-muted block">Quiet Hours</span>
          <span className="text-ink flex items-center gap-1 mt-0.5 font-mono text-[11px]">
            {profile.quietHours ? (
              <>
                <Clock className="w-3 h-3 text-ink-muted" />
                {profile.quietHours.start} - {profile.quietHours.end}
              </>
            ) : (
              'None specified'
            )}
          </span>
        </div>
      </div>
    </div>
  );
};
