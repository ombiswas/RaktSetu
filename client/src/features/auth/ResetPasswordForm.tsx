import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { http, ApiError } from '../../lib/http';

const resetPasswordSchema = z
  .object({
    password: z.string().min(8, 'New password must be at least 8 characters long'),
    confirmPassword: z.string().min(1, 'Confirm new password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type ResetPasswordFormData = z.infer<typeof resetPasswordSchema>;

export const ResetPasswordForm: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const navigate = useNavigate();
  const [isSuccess, setIsSuccess] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormData>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const onSubmit = async (data: ResetPasswordFormData) => {
    if (!token) {
      setApiError('Missing reset token. Please use the link provided in your email.');
      return;
    }

    setApiError(null);
    try {
      await http.post('/auth/reset-password', {
        token,
        newPassword: data.password,
      });
      setIsSuccess(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError('Failed to reset password. The token may be expired or invalid.');
      }
    }
  };

  if (!token) {
    return (
      <div className="w-full max-w-md mx-auto">
        <div className="bg-card border border-hairline rounded-sm p-8 text-center">
          <p className="font-mono text-xs uppercase tracking-wider text-crimson mb-2">Invalid</p>
          <h1 className="text-lg text-ink font-sans mb-3">Missing reset token</h1>
          <p className="text-xs text-ink-muted leading-relaxed mb-6">
            No password reset token was supplied. Please click the full link in the recovery email.
          </p>
          <Link to="/forgot-password">
            <Button variant="outline" className="w-full">
              Request New Token
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  if (isSuccess) {
    return (
      <div className="w-full max-w-md mx-auto">
        <div className="bg-card border border-hairline rounded-sm p-8 text-center">
          <p className="font-mono text-xs uppercase tracking-wider text-emerald-400 mb-2">
            Updated
          </p>
          <h1 className="text-lg text-ink font-sans mb-3">Password changed</h1>
          <p className="text-xs text-ink-muted leading-relaxed mb-6">
            Your credentials have been successfully updated. You may now authenticate with your new
            password.
          </p>
          <Button variant="primary" className="w-full" onClick={() => navigate('/login')}>
            Proceed to Login
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="bg-card border border-hairline rounded-sm p-8">
        <div className="mb-6">
          <p className="font-mono text-xs uppercase tracking-wider text-crimson mb-1">Security</p>
          <h1 className="text-xl text-ink font-sans">Set new password</h1>
          <p className="text-xs text-ink-muted mt-1">Enter a strong replacement password.</p>
        </div>

        {apiError && (
          <div className="mb-6 p-3 bg-crimson/10 border border-crimson/30 rounded-sm">
            <p className="text-xs text-crimson font-mono">{apiError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <FormField label="New Password" error={errors.password?.message} required>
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
              placeholder="Confirm new password"
              hasError={Boolean(errors.confirmPassword)}
              {...register('confirmPassword')}
            />
          </FormField>

          <Button type="submit" variant="primary" className="w-full mt-2" isLoading={isSubmitting}>
            Update Password
          </Button>
        </form>
      </div>
    </div>
  );
};
