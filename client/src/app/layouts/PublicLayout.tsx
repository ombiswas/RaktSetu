import React from 'react';
import { Outlet, Link } from 'react-router-dom';

export const PublicLayout: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Header */}
      <header className="border-b border-hairline bg-canvas">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 group">
            <span className="w-2.5 h-2.5 rounded-full bg-crimson inline-block group-hover:scale-110 transition-transform" />
            <span className="font-mono text-sm tracking-wider uppercase font-normal text-ink">
              RaktSetu
            </span>
            <span className="hidden sm:inline font-mono text-[10px] text-ink-muted uppercase border-l border-hairline pl-2 ml-1">
              Emergency Matching
            </span>
          </Link>

          <nav className="flex items-center gap-4 text-xs font-mono">
            <Link to="/login" className="text-ink-muted hover:text-ink transition-colors">
              Sign In
            </Link>
            <Link
              to="/register"
              className="px-3 py-1.5 rounded-pill bg-canvas-soft border border-hairline text-ink hover:border-ink-muted transition-colors"
            >
              Register
            </Link>
          </nav>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="border-t border-hairline py-4 bg-canvas">
        <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] font-mono text-ink-muted">
          <span>RAKTSETU · CLINICAL EMERGENCY BLOOD-DONOR COORDINATION</span>
          <span>ZERO-COMMERCIAL · INFRASTRUCTURE GRADE</span>
        </div>
      </footer>
    </div>
  );
};
