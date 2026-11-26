import React, { Suspense, lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { PublicLayout } from './layouts/PublicLayout';
import { DashboardLayout } from './layouts/DashboardLayout';
import { RequireAuth } from './guards/RequireAuth';
import { RequireRole } from './guards/RequireRole';
import { RequireActive } from './guards/RequireActive';

const PageLoader: React.FC = () => (
  <div className="min-h-[40vh] flex items-center justify-center p-8">
    <div className="flex items-center gap-2 font-mono text-xs text-body-mid">
      <span className="w-2 h-2 rounded-full bg-accent-sunset animate-pulse" />
      <span>LOADING VIEW...</span>
    </div>
  </div>
);

const withSuspense = (Component: React.ComponentType) => (
  <Suspense fallback={<PageLoader />}>
    <Component />
  </Suspense>
);

// Route-level code-splitting via React.lazy
const LandingPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const PendingApprovalPage = lazy(() => import('./pages/PendingApprovalPage').then((m) => ({ default: m.PendingApprovalPage })));
const LoginForm = lazy(() => import('../features/auth/LoginForm').then((m) => ({ default: m.LoginForm })));
const RegisterForm = lazy(() => import('../features/auth/RegisterForm').then((m) => ({ default: m.RegisterForm })));
const ForgotPasswordForm = lazy(() => import('../features/auth/ForgotPasswordForm').then((m) => ({ default: m.ForgotPasswordForm })));
const ResetPasswordForm = lazy(() => import('../features/auth/ResetPasswordForm').then((m) => ({ default: m.ResetPasswordForm })));
const DonorDashboard = lazy(() => import('../features/donor/DonorDashboard').then((m) => ({ default: m.DonorDashboard })));
const HospitalProfileScreen = lazy(() => import('../features/hospital/HospitalProfileScreen').then((m) => ({ default: m.HospitalProfileScreen })));
const RequestListPage = lazy(() => import('../features/requests/RequestListPage').then((m) => ({ default: m.RequestListPage })));
const CreateRequestForm = lazy(() => import('../features/requests/CreateRequestForm').then((m) => ({ default: m.CreateRequestForm })));
const RequestDetailPage = lazy(() => import('../features/requests/RequestDetailPage').then((m) => ({ default: m.RequestDetailPage })));
const HospitalLiveStatusPage = lazy(() => import('../features/requests/HospitalLiveStatusPage').then((m) => ({ default: m.HospitalLiveStatusPage })));
const DonorInboxPage = lazy(() => import('../features/notifications/DonorInboxPage').then((m) => ({ default: m.DonorInboxPage })));
const PendingOrganisationsQueue = lazy(() => import('../features/admin/PendingOrganisationsQueue').then((m) => ({ default: m.PendingOrganisationsQueue })));
const InventoryScreen = lazy(() => import('../features/inventory/InventoryScreen').then((m) => ({ default: m.InventoryScreen })));
const AnalyticsDashboard = lazy(() => import('../features/analytics/AnalyticsDashboard').then((m) => ({ default: m.AnalyticsDashboard })));
const PlanningPage = lazy(() => import('../features/forecasting/PlanningPage').then((m) => ({ default: m.PlanningPage })));
const SimulationResultsPage = lazy(() => import('../features/experiments/SimulationResultsPage').then((m) => ({ default: m.SimulationResultsPage })));

export const router = createBrowserRouter([
  // Public Routes
  {
    element: <PublicLayout />,
    children: [
      {
        path: '/',
        element: withSuspense(LandingPage),
      },
      {
        path: '/login',
        element: withSuspense(LoginForm),
      },
      {
        path: '/register',
        element: withSuspense(RegisterForm),
      },
      {
        path: '/forgot-password',
        element: withSuspense(ForgotPasswordForm),
      },
      {
        path: '/reset-password',
        element: withSuspense(ResetPasswordForm),
      },
    ],
  },

  // Institutional Pending Verification Screen
  {
    path: '/pending-approval',
    element: (
      <RequireAuth>
        <DashboardLayout />
      </RequireAuth>
    ),
    children: [
      {
        index: true,
        element: withSuspense(PendingApprovalPage),
      },
    ],
  },

  // Donor Protected Area
  {
    path: '/donor',
    element: (
      <RequireAuth>
        <RequireRole roles={['donor']}>
          <DashboardLayout />
        </RequireRole>
      </RequireAuth>
    ),
    children: [
      {
        index: true,
        element: withSuspense(DonorDashboard),
      },
      {
        path: 'inbox',
        element: withSuspense(DonorInboxPage),
      },
    ],
  },

  // Hospital & Blood Bank Protected Area
  {
    path: '/hospital',
    element: (
      <RequireAuth>
        <RequireRole roles={['hospital', 'bloodbank']}>
          <RequireActive>
            <DashboardLayout />
          </RequireActive>
        </RequireRole>
      </RequireAuth>
    ),
    children: [
      {
        index: true,
        element: withSuspense(HospitalProfileScreen),
      },
      {
        path: 'requests',
        element: withSuspense(RequestListPage),
      },
      {
        path: 'requests/new',
        element: withSuspense(CreateRequestForm),
      },
      {
        path: 'requests/:id',
        element: withSuspense(RequestDetailPage),
      },
      {
        path: 'requests/:id/live',
        element: withSuspense(HospitalLiveStatusPage),
      },
      {
        path: 'inventory',
        element: withSuspense(InventoryScreen),
      },
      {
        path: 'planning',
        element: withSuspense(PlanningPage),
      },
      {
        path: 'experiments',
        element: withSuspense(SimulationResultsPage),
      },
      {
        path: 'analytics',
        element: withSuspense(AnalyticsDashboard),
      },
    ],
  },

  // Admin Protected Area
  {
    path: '/admin',
    element: (
      <RequireAuth>
        <RequireRole roles={['admin']}>
          <RequireActive>
            <DashboardLayout />
          </RequireActive>
        </RequireRole>
      </RequireAuth>
    ),
    children: [
      {
        index: true,
        element: withSuspense(PendingOrganisationsQueue),
      },
      {
        path: 'analytics',
        element: withSuspense(AnalyticsDashboard),
      },
      {
        path: 'planning',
        element: withSuspense(PlanningPage),
      },
      {
        path: 'experiments',
        element: withSuspense(SimulationResultsPage),
      },
    ],
  },

  // Catch-all
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
]);
