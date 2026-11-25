import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { ApiError } from '../../lib/http';

const registerSchema = z
  .object({
    email: z.string().email('Please enter a valid email address').toLowerCase().trim(),
    role: z.enum(['donor', 'hospital', 'bloodbank']),
    password: z.string().min(8, 'Password must be at least 8 characters long'),
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type RegisterFormData = z.infer<typeof registerSchema>;

export const RegisterForm: React.FC = () => {
  const { register: registerAuth } = useAuth();
  const navigate = useNavigate();
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      email: '',
      role: 'donor',
      password: '',
      confirmPassword: '',
    },
  });

  const selectedRole = watch('role');

  const onSubmit = async (data: RegisterFormData) => {
    setApiError(null);
    try {
      const user = await registerAuth(data.email, data.password, data.role);

      if (user.role === 'donor') {
        navigate('/donor', { replace: true });
      } else {
        // Hospitals and bloodbanks start as pending
        navigate('/pending-approval', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError('Registration failed. Please check your inputs.');
      }
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="bg-card border border-hairline rounded-sm p-8">
        <div className="mb-6">
          <p className="font-mono text-xs uppercase tracking-wider text-crimson mb-1">Enrollment</p>
          <h1 className="text-xl text-ink font-sans">Create an account</h1>
          <p className="text-xs text-ink-muted mt-1">
            Join the emergency blood coordination network.
          </p>
        </div>

        {apiError && (
          <div className="mb-6 p-3 bg-crimson/10 border border-crimson/30 rounded-sm">
            <p className="text-xs text-crimson font-mono">{apiError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block font-mono text-xs uppercase tracking-wider text-ink-muted mb-2">
              Select Role
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'donor', title: 'Donor', desc: 'Emergency donor' },
                  { id: 'hospital', title: 'Hospital', desc: 'Patient requests' },
                  { id: 'bloodbank', title: 'Blood Bank', desc: 'Stock repository' },
                ] as const
              ).map((r) => {
                const isSelected = selectedRole === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setValue('role', r.id)}
                    className={`p-3 text-left border rounded-sm transition-colors ${
                      isSelected
                        ? 'border-crimson bg-crimson/5 text-ink'
                        : 'border-hairline bg-canvas-soft text-ink-muted hover:border-ink-muted'
                    }`}
                  >
                    <p className="font-mono text-xs uppercase tracking-wide font-normal">
                      {r.title}
                    </p>
                    <p className="text-[10px] mt-0.5 text-ink-muted line-clamp-1">{r.desc}</p>
                  </button>
                );
              })}
            </div>
            {selectedRole !== 'donor' && (
              <p className="mt-2 text-[11px] text-amber-500 font-mono">
                Institutional accounts require administrative verification before emergency requests
                can be submitted.
              </p>
            )}
          </div>

          <FormField label="Email Address" error={errors.email?.message} required>
            <Input
              type="email"
              autoComplete="email"
              placeholder="user@example.com"
              hasError={Boolean(errors.email)}
              {...register('email')}
            />
          </FormField>

          <FormField label="Password" error={errors.password?.message} required>
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="Minimum 8 characters"
              hasError={Boolean(errors.password)}
              {...register('password')}
            />
          </FormField>

          <FormField label="Confirm Password" error={errors.confirmPassword?.message} required>
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="Confirm password"
              hasError={Boolean(errors.confirmPassword)}
              {...register('confirmPassword')}
            />
          </FormField>

          <Button type="submit" variant="primary" className="w-full mt-2" isLoading={isSubmitting}>
            Register Account
          </Button>
        </form>

        <div className="mt-6 pt-6 border-t border-hairline text-center">
          <p className="text-xs text-ink-muted">
            Already registered?{' '}
            <Link to="/login" className="text-ink hover:underline font-mono">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
