import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { ApiError } from '../../lib/http';

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address').toLowerCase().trim(),
  password: z.string().min(1, 'Password is required'),
});

type LoginFormData = z.infer<typeof loginSchema>;

export const LoginForm: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const onSubmit = async (data: LoginFormData) => {
    setApiError(null);
    try {
      const user = await login(data.email, data.password);
      const from = (location.state as { from?: { pathname: string } })?.from?.pathname;

      if (from) {
        navigate(from, { replace: true });
        return;
      }

      // Route based on role
      if (user.role === 'admin') {
        navigate('/admin', { replace: true });
      } else if (user.role === 'hospital' || user.role === 'bloodbank') {
        if (user.status === 'pending') {
          navigate('/pending-approval', { replace: true });
        } else {
          navigate('/hospital', { replace: true });
        }
      } else {
        navigate('/donor', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError('Authentication failed. Please verify credentials.');
      }
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="bg-card border border-hairline rounded-sm p-8">
        <div className="mb-6">
          <p className="font-mono text-xs uppercase tracking-wider text-crimson mb-1">
            Access Verification
          </p>
          <h1 className="text-xl text-ink font-sans">Sign in to RaktSetu</h1>
          <p className="text-xs text-ink-muted mt-1">Emergency blood-donor coordination system.</p>
        </div>

        {apiError && (
          <div className="mb-6 p-3 bg-crimson/10 border border-crimson/30 rounded-sm">
            <p className="text-xs text-crimson font-mono">{apiError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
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
              autoComplete="current-password"
              placeholder="••••••••"
              hasError={Boolean(errors.password)}
              {...register('password')}
            />
          </FormField>

          <div className="flex items-center justify-end">
            <Link
              to="/forgot-password"
              className="font-mono text-xs text-ink-muted hover:text-ink transition-colors"
            >
              Forgot password?
            </Link>
          </div>

          <Button type="submit" variant="primary" className="w-full mt-2" isLoading={isSubmitting}>
            Authenticate
          </Button>
        </form>

        <div className="mt-6 pt-6 border-t border-hairline text-center">
          <p className="text-xs text-ink-muted">
            Do not have an account?{' '}
            <Link to="/register" className="text-ink hover:underline font-mono">
              Register here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
