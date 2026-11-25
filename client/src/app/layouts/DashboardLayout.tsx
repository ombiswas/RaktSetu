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
