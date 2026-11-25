import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus } from 'lucide-react';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../../components/ui/Table';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { EmptyState } from '../../components/ui/EmptyState';
import { useToast } from '../../components/ui/Toast';
import { http, ApiError } from '../../lib/http';
import type { DonationRecord } from './types';

const logDonationSchema = z.object({
  donationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please enter date as YYYY-MM-DD'),
  units: z.number().int().min(1, 'Units must be at least 1').max(5, 'Maximum 5 units'),
  facilityName: z.string().optional(),
  notes: z.string().optional(),
});

type LogDonationFormData = z.infer<typeof logDonationSchema>;

interface DonationHistoryListProps {
  history: DonationRecord[];
  onDonationLogged: () => void;
}

export const DonationHistoryList: React.FC<DonationHistoryListProps> = ({
  history,
  onDonationLogged,
}) => {
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LogDonationFormData>({
    resolver: zodResolver(logDonationSchema),
    defaultValues: {
      donationDate: new Date().toISOString().slice(0, 10),
      units: 1,
      facilityName: '',
      notes: '',
    },
  });

  const onSubmit = async (data: LogDonationFormData) => {
    setApiError(null);
    try {
      await http.post('/donors/me/donations', {
        donationDate: data.donationDate,
        units: Number(data.units),
        facilityName: data.facilityName || undefined,
        notes: data.notes || undefined,
      });

      toast({
        title: 'Donation Logged',
        description: 'New donation record added and eligibility schedule recalculated.',
        type: 'success',
      });

      reset();
      setIsOpen(false);
      onDonationLogged();
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError('Failed to record donation. Please try again.');
      }
    }
  };

  return (
    <div className="bg-card border border-hairline rounded-sm p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">
            Clinical Records
          </p>
          <h2 className="text-base text-ink font-sans">Donation History</h2>
        </div>
        <Button
          variant="outline-sm"
          onClick={() => {
            setApiError(null);
            setIsOpen(true);
          }}
          className="flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Record Donation</span>
        </Button>
      </div>

      {history.length === 0 ? (
        <EmptyState
          title="No recorded donations"
          description="Log past whole blood or platelet donations to keep your medical eligibility timeline up to date."
          action={
            <Button variant="outline-sm" onClick={() => setIsOpen(true)}>
              Log First Donation
            </Button>
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Units</TableHead>
              <TableHead>Facility / Blood Bank</TableHead>
              <TableHead>Clinical Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {history.map((record, index) => (
              <TableRow key={record._id || index}>
                <TableCell className="font-mono text-xs">
                  {new Date(record.donationDate).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </TableCell>
                <TableCell className="font-mono text-xs">{record.units} unit(s)</TableCell>
                <TableCell className="text-xs text-ink-muted">
                  {record.facilityName || 'Not specified'}
                </TableCell>
                <TableCell className="text-xs text-ink-muted">{record.notes || '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {/* Record Donation Dialog */}
      <Dialog isOpen={isOpen} onClose={() => setIsOpen(false)} title="Record Clinical Donation">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <p className="text-xs text-ink-muted">
            Logging a donation immediately recalculates your mandatory clinical deferral interval.
          </p>

          {apiError && (
            <div className="p-2.5 bg-crimson/10 border border-crimson/30 rounded-sm">
              <p className="text-xs text-crimson font-mono">{apiError}</p>
            </div>
          )}

          <FormField label="Donation Date" error={errors.donationDate?.message} required>
            <Input
              type="date"
              hasError={Boolean(errors.donationDate)}
              {...register('donationDate')}
            />
          </FormField>

          <FormField label="Units (Whole Blood)" error={errors.units?.message} required>
            <Input
              type="number"
              min="1"
              max="5"
              hasError={Boolean(errors.units)}
              {...register('units', { valueAsNumber: true })}
            />
          </FormField>

          <FormField label="Facility / Blood Bank" error={errors.facilityName?.message}>
            <Input
              placeholder="e.g. City Blood Center"
              hasError={Boolean(errors.facilityName)}
              {...register('facilityName')}
            />
          </FormField>

          <FormField label="Clinical Notes" error={errors.notes?.message}>
            <Input
              placeholder="e.g. Voluntary camp, Hb 14.2 g/dL"
              hasError={Boolean(errors.notes)}
              {...register('notes')}
            />
          </FormField>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-hairline">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              Save Record
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
