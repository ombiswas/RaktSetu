import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from 'react-router-dom';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { http, ApiError } from '../../lib/http';

const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address').toLowerCase().trim(),
});

type ForgotPasswordFormData = z.infer<typeof forgotPasswordSchema>;

export const ForgotPasswordForm: React.FC = () => {
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (data: ForgotPasswordFormData) => {
    setApiError(null);
    try {
      await http.post('/auth/forgot-password', { email: data.email });
      setIsSubmitted(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError('Unable to process password reset request.');
      }
    }
  };

  if (isSubmitted) {
    return (
      <div className="w-full max-w-md mx-auto">
        <div className="bg-card border border-hairline rounded-sm p-8 text-center">
          <p className="font-mono text-xs uppercase tracking-wider text-crimson mb-2">Dispatched</p>
          <h1 className="text-lg text-ink font-sans mb-3">Reset link issued</h1>
          <p className="text-xs text-ink-muted leading-relaxed mb-6">
            If an account is associated with that email address, password reset instructions have
            been dispatched.
          </p>
          <Link to="/login">
            <Button variant="outline" className="w-full">
              Return to Login
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="bg-card border border-hairline rounded-sm p-8">
        <div className="mb-6">
          <p className="font-mono text-xs uppercase tracking-wider text-crimson mb-1">Recovery</p>
          <h1 className="text-xl text-ink font-sans">Reset password</h1>
          <p className="text-xs text-ink-muted mt-1">
            Provide registered account email to receive a secure recovery token.
          </p>
        </div>

        {apiError && (
          <div className="mb-6 p-3 bg-crimson/10 border border-crimson/30 rounded-sm">
            <p className="text-xs text-crimson font-mono">{apiError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <FormField label="Registered Email" error={errors.email?.message} required>
            <Input
              type="email"
              autoComplete="email"
              placeholder="user@example.com"
              hasError={Boolean(errors.email)}
              {...register('email')}
            />
          </FormField>

          <Button type="submit" variant="primary" className="w-full mt-2" isLoading={isSubmitting}>
            Send Reset Instructions
          </Button>
        </form>

        <div className="mt-6 pt-6 border-t border-hairline text-center">
          <Link to="/login" className="text-xs text-ink-muted hover:text-ink font-mono">
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
};
