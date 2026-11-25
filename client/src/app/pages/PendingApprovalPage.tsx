import React from 'react';
import { Clock, RefreshCw, LogOut } from 'lucide-react';
import { useAuth } from '../../features/auth/AuthContext';
import { Button } from '../../components/ui/Button';

export const PendingApprovalPage: React.FC = () => {
  const { user, refreshUser, logout } = useAuth();

  return (
    <div className="max-w-lg mx-auto py-12 px-4">
      <div className="bg-card border border-hairline rounded-sm p-8 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
          <Clock className="w-6 h-6 text-amber-500" />
        </div>

        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-amber-500 mb-1">
            Audit Pending
          </p>
          <h1 className="text-xl text-ink font-sans">Institutional Review in Progress</h1>
          <p className="text-xs text-ink-muted mt-2 leading-relaxed">
            Your registration as an institutional partner (
            <span className="text-ink font-mono">{user?.email}</span>) is currently awaiting
            administrative license verification.
          </p>
        </div>

        <div className="p-3 bg-canvas-soft border border-hairline rounded-sm text-left">
          <p className="text-[11px] text-ink-muted leading-relaxed">
            Emergency dispatch permissions are granted once medical licenses are confirmed by the
            health authority audit desk. This typically completes within 24 hours.
          </p>
        </div>

        <div className="pt-4 flex flex-col sm:flex-row gap-2 justify-center">
          <Button
            variant="outline"
            onClick={() => void refreshUser()}
            className="flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Check Verification Status
          </Button>
          <Button
            variant="ghost"
            onClick={() => void logout()}
            className="flex items-center justify-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </Button>
        </div>
      </div>
    </div>
  );
};
