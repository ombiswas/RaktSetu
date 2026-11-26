import React, { useState, useId } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, ShieldAlert } from 'lucide-react';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Button } from '../../components/ui/Button';
import { LocationPicker } from '../../components/map/LocationPicker';
import { useToast } from '../../components/ui/Toast';
import { http, ApiError } from '../../lib/http';
import type { BloodGroup } from '../donor/types';
import type { RequestUrgency, BloodRequest } from './types';
import type { HospitalProfile } from '../hospital/types';

const bloodGroups: BloodGroup[] = ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'];

const createRequestSchema = z.object({
  bloodGroup: z.enum(['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+']),
  component: z.enum(['whole_blood', 'prbc']),
  unitsNeeded: z.number().int().min(1, 'Minimum 1 unit').max(20, 'Maximum 20 units'),
  urgency: z.enum(['critical', 'urgent', 'standard']),
  neededBy: z.string().min(1, 'Target deadline is required'),
  coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
});

type CreateRequestFormData = z.infer<typeof createRequestSchema>;

export const CreateRequestForm: React.FC = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [apiError, setApiError] = useState<string | null>(null);

  // Generate a stable idempotency key for this form session
  const fallbackKey = useId();
  const [idempotencyKey] = useState<string>(() => {
    return typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `req-${Date.now()}-${fallbackKey}`;
  });

  // Query hospital profile to pre-fill location coordinates
  const { data: hospital } = useQuery<HospitalProfile | null>({
    queryKey: ['hospital-profile'],
    queryFn: async () => {
      try {
        return await http.get<HospitalProfile>('/hospitals/me');
      } catch {
        return null;
      }
    },
    staleTime: Infinity,
  });

  // Default neededBy to 4 hours in the future formatted as YYYY-MM-DDTHH:mm
  const defaultNeededBy = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString().slice(0, 16);

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CreateRequestFormData>({
    resolver: zodResolver(createRequestSchema),
    values: {
      bloodGroup: 'O-',
      component: 'whole_blood',
      unitsNeeded: 2,
      urgency: 'critical',
      neededBy: defaultNeededBy,
      coordinates: hospital?.location?.coordinates ?? [77.209, 28.6139],
    },
    resetOptions: {
      keepDirtyValues: true, // Retain entered data on submission errors!
    },
  });

  const selectedUrgency = watch('urgency');

  const onSubmit = async (data: CreateRequestFormData) => {
    setApiError(null);

    const neededByDate = new Date(data.neededBy);
    if (neededByDate.getTime() <= Date.now()) {
      setApiError('The deadline must be a future date and time.');
      return;
    }

    try {
      const result = await http.post<{ request: BloodRequest }>(
        '/blood-requests',
        {
          bloodGroup: data.bloodGroup,
          component: data.component,
          unitsNeeded: Number(data.unitsNeeded),
          urgency: data.urgency,
          neededBy: neededByDate.toISOString(),
          location: {
            type: 'Point',
            coordinates: data.coordinates,
          },
        },
        {
          headers: {
            'Idempotency-Key': idempotencyKey,
          },
        },
      );

      toast({
        title: 'Emergency Request Dispatched',
        description: `Request for ${data.unitsNeeded} unit(s) of ${data.bloodGroup} logged to matching network.`,
        type: 'success',
      });

      navigate(`/hospital/requests/${result.request._id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError('Failed to dispatch blood request. Please check your network connection.');
      }
    }
  };

  const urgencyOptions: {
    id: RequestUrgency;
    title: string;
    target: string;
    description: string;
    borderClass: string;
  }[] = [
    {
      id: 'critical',
      title: 'Critical Emergency',
      target: 'Immediate dispatch (<30 min)',
      description: 'Acute hemorrhage, trauma resuscitation, or severe intraoperative blood loss.',
      borderClass: 'border-crimson text-crimson bg-crimson/5',
    },
    {
      id: 'urgent',
      title: 'High Urgency',
      target: 'Dispatch within 2-4 hours',
      description: 'Severe symptomatic anemia, planned emergency surgery, platelet deficit.',
      borderClass: 'border-amber-500 text-amber-500 bg-amber-500/5',
    },
    {
      id: 'standard',
      title: 'Standard Procedure',
      target: 'Scheduled delivery (24+ hours)',
      description: 'Elective surgical reserve, routine transfusion replacement.',
      borderClass: 'border-hairline text-ink-muted bg-canvas-soft',
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6 py-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link
          to="/hospital/requests"
          className="p-2 border border-hairline rounded-sm hover:bg-canvas-soft transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-ink-muted" />
        </Link>
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-crimson" />
            <h1 className="text-xl text-ink font-sans">Initiate Blood Requisition</h1>
          </div>
          <p className="text-xs text-ink-muted">
            Coordinate donor matching across compatible voluntary donors and blood banks.
          </p>
        </div>
      </div>

      <div className="bg-card border border-hairline rounded-sm p-6">
        {apiError && (
          <div className="mb-6 p-3 bg-crimson/10 border border-crimson/30 rounded-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-crimson flex-shrink-0 mt-0.5" />
            <p className="text-xs text-crimson font-mono">{apiError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {/* Urgency Selector */}
          <div>
            <label className="block font-mono text-xs uppercase tracking-wider text-ink-muted mb-2">
              Urgency Classification *
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {urgencyOptions.map((opt) => {
                const isSelected = selectedUrgency === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setValue('urgency', opt.id)}
                    className={`p-3.5 text-left border rounded-sm transition-all ${
                      isSelected
                        ? `${opt.borderClass} ring-1 ring-white/20`
                        : 'border-hairline bg-canvas-soft text-ink-muted hover:border-ink-muted'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono text-xs uppercase tracking-wide">{opt.title}</span>
                    </div>
                    <p className="font-mono text-[11px] text-ink">{opt.target}</p>
                    <p className="text-[10px] text-ink-muted mt-1 leading-snug">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Required Blood Group" error={errors.bloodGroup?.message} required>
              <Select {...register('bloodGroup')} hasError={Boolean(errors.bloodGroup)}>
                {bloodGroups.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Component Type" error={errors.component?.message} required>
              <Select {...register('component')} hasError={Boolean(errors.component)}>
                <option value="whole_blood">Whole Blood</option>
                <option value="prbc">Packed Red Blood Cells (PRBC)</option>
              </Select>
            </FormField>

            <FormField label="Units Required" error={errors.unitsNeeded?.message} required>
              <Input
                type="number"
                min="1"
                max="20"
                hasError={Boolean(errors.unitsNeeded)}
                {...register('unitsNeeded', { valueAsNumber: true })}
              />
            </FormField>
          </div>

          <FormField
            label="Needed By (Delivery Deadline)"
            hint="Maximum acceptable delivery timestamp for medical intervention"
            error={errors.neededBy?.message}
            required
          >
            <Input
              type="datetime-local"
              hasError={Boolean(errors.neededBy)}
              {...register('neededBy')}
            />
          </FormField>

          {/* Location Picker */}
          <div>
            <Controller
              name="coordinates"
              control={control}
              render={({ field }) => (
                <LocationPicker
                  label="Delivery / Transfusion Point (Map Confirmation)"
                  value={field.value}
                  onChange={(coords) => field.onChange(coords)}
                  error={errors.coordinates?.message}
                />
              )}
            />
          </div>

          <div className="pt-2 flex items-center justify-between border-t border-hairline">
            <span className="font-mono text-[10px] text-ink-muted uppercase">
              IDEMPOTENCY SESSION: {idempotencyKey.slice(0, 8)}...
            </span>
            <div className="flex gap-2">
              <Link to="/hospital/requests">
                <Button type="button" variant="ghost">
                  Cancel
                </Button>
              </Link>
              <Button type="submit" variant="primary" isLoading={isSubmitting}>
                Dispatch Blood Requisition
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
