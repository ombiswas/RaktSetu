import React from 'react';
import { Outlet, Link, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../features/auth/AuthContext';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

export const DashboardLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const getRoleBadgeVariant = (role?: string) => {
    switch (role) {
      case 'admin':
        return 'danger';
      case 'hospital':
      case 'bloodbank':
        return 'outline';
      default:
        return 'success';
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Top Navbar */}
      <header className="border-b border-hairline bg-canvas sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-crimson inline-block" />
              <span className="font-mono text-sm tracking-wider uppercase font-normal text-ink">
                RaktSetu
              </span>
            </Link>
            {user && (
              <Badge variant={getRoleBadgeVariant(user.role)}>{user.role.toUpperCase()}</Badge>
            )}

            {user && (user.role === 'hospital' || user.role === 'bloodbank') && (
              <nav className="hidden md:flex items-center gap-1 pl-4 ml-2 border-l border-hairline font-mono text-xs">
                <Link
                  to="/hospital"
                  className="px-2.5 py-1 rounded-sm text-ink-muted hover:text-ink hover:bg-canvas-soft transition-colors"
                >
                  Facility Profile
                </Link>
                <Link
                  to="/hospital/requests"
                  className="px-2.5 py-1 rounded-sm text-ink-muted hover:text-ink hover:bg-canvas-soft transition-colors"
                >
                  Requisitions
                </Link>
                <Link
                  to="/hospital/inventory"
                  className="px-2.5 py-1 rounded-sm text-ink-muted hover:text-ink hover:bg-canvas-soft transition-colors"
                >
                  Inventory
                </Link>
                <Link
                  to="/hospital/planning"
                  className="px-2.5 py-1 rounded-sm text-ink-muted hover:text-ink hover:bg-canvas-soft transition-colors"
                >
                  Demand Planning
                </Link>
                <Link
                  to="/hospital/analytics"
                  className="px-2.5 py-1 rounded-sm text-ink-muted hover:text-ink hover:bg-canvas-soft transition-colors"
                >
                  Analytics
                </Link>
                <Link
                  to="/hospital/requests/new"
                  className="px-2.5 py-1 rounded-sm text-crimson hover:bg-crimson/10 transition-colors"
                >
                  + New Requisition
                </Link>
              </nav>
            )}

            {user && user.role === 'admin' && (
              <nav className="hidden md:flex items-center gap-1 pl-4 ml-2 border-l border-hairline font-mono text-xs">
                <Link
                  to="/admin"
                  className="px-2.5 py-1 rounded-sm text-ink-muted hover:text-ink hover:bg-canvas-soft transition-colors"
                >
                  Verification Queue
                </Link>
                <Link
                  to="/admin/analytics"
                  className="px-2.5 py-1 rounded-sm text-ink-muted hover:text-ink hover:bg-canvas-soft transition-colors"
                >
                  System Analytics
                </Link>
                <Link
                  to="/admin/planning"
                  className="px-2.5 py-1 rounded-sm text-ink-muted hover:text-ink hover:bg-canvas-soft transition-colors"
                >
                  Demand Planning
                </Link>
                <Link
                  to="/admin/experiments"
                  className="px-2.5 py-1 rounded-sm text-ink-muted hover:text-ink hover:bg-canvas-soft transition-colors"
                >
                  Simulation Evaluation
                </Link>
              </nav>
            )}

            {user && user.role === 'donor' && (
              <nav className="hidden md:flex items-center gap-1 pl-4 ml-2 border-l border-hairline font-mono text-xs">
                <Link
                  to="/donor"
                  className="px-2.5 py-1 rounded-sm text-ink-muted hover:text-ink hover:bg-canvas-soft transition-colors"
                >
                  Profile & Eligibility
                </Link>
                <Link
                  to="/donor/inbox"
                  className="px-2.5 py-1 rounded-sm text-crimson hover:bg-crimson/10 transition-colors flex items-center gap-1.5"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-crimson animate-pulse" />
                  Dispatch Inbox
                </Link>
              </nav>
            )}
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <span className="hidden sm:inline font-mono text-xs text-ink-muted">
                {user.email}
              </span>
            )}
            <Button
              variant="outline-sm"
              onClick={() => void handleLogout()}
              className="flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Exit</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Mobile Subnav for 360px+ viewport */}
      {user && (
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden border-b border-hairline bg-canvas-soft px-3 py-2 flex items-center gap-1.5 overflow-x-auto text-xs font-mono whitespace-nowrap"
        >
          {user.role === 'hospital' || user.role === 'bloodbank' ? (
            <>
              <Link to="/hospital" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-ink">Profile</Link>
              <Link to="/hospital/requests" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-ink">Requests</Link>
              <Link to="/hospital/requests/new" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-accent-sunset">+ New</Link>
              <Link to="/hospital/inventory" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-ink">Inventory</Link>
              <Link to="/hospital/planning" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-ink">Planning</Link>
              <Link to="/hospital/analytics" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-ink">Analytics</Link>
            </>
          ) : user.role === 'donor' ? (
            <>
              <Link to="/donor" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-ink">Profile</Link>
              <Link to="/donor/inbox" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-accent-sunset">Inbox</Link>
            </>
          ) : user.role === 'admin' ? (
            <>
              <Link to="/admin" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-ink">Queue</Link>
              <Link to="/admin/analytics" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-ink">Analytics</Link>
              <Link to="/admin/planning" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-ink">Planning</Link>
              <Link to="/admin/experiments" className="px-2.5 py-1 rounded-pill bg-canvas border border-hairline text-ink">Simulations</Link>
            </>
          ) : null}
        </nav>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        <Outlet />
      </main>

      {/* Bottom status bar */}
      <footer className="border-t border-hairline py-3 bg-canvas">
        <div className="max-w-6xl mx-auto px-4 flex items-center justify-between text-[11px] font-mono text-ink-muted">
          <span>SYSTEM ACTIVE · ENCRYPTED IN-MEMORY SESSION</span>
          <span>RAKTSETU DISPATCH NODE</span>
        </div>
      </footer>
    </div>
  );
};
