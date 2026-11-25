import React from 'react';
import { Navigate, Link } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { Button } from '../../components/ui/Button';

export const LandingPage: React.FC = () => {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return null;
  }

  // If already logged in, redirect to primary role dashboard
  if (user) {
    if (user.role === 'admin') return <Navigate to="/admin" replace />;
    if (user.role === 'hospital' || user.role === 'bloodbank') {
      if (user.status === 'pending') return <Navigate to="/pending-approval" replace />;
      return <Navigate to="/hospital" replace />;
    }
    return <Navigate to="/donor" replace />;
  }

  return (
    <div className="max-w-xl mx-auto text-center space-y-6">
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-pill bg-crimson/10 border border-crimson/20">
        <span className="w-1.5 h-1.5 rounded-full bg-crimson" />
        <span className="font-mono text-[11px] uppercase tracking-wider text-crimson">
          High-Urgency Clinical Blood Logistics
        </span>
      </div>

      <h1 className="text-3xl sm:text-4xl font-sans text-ink leading-tight">
        Precision Blood Matching and Emergency Dispatch
      </h1>

      <p className="text-sm text-ink-muted leading-relaxed max-w-lg mx-auto">
        RaktSetu connects emergency clinical blood banks and hospitals with strictly verified,
        geographically eligible voluntary donors in real-time.
      </p>

      <div className="pt-4 flex flex-col sm:flex-row gap-3 justify-center">
        <Link to="/register">
          <Button variant="primary" className="w-full sm:w-auto px-6">
            Register as Donor or Facility
          </Button>
        </Link>
        <Link to="/login">
          <Button variant="outline" className="w-full sm:w-auto px-6">
            Sign In to System
          </Button>
        </Link>
      </div>
    </div>
  );
};
