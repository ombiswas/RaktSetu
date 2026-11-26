import { createBrowserRouter, Navigate } from 'react-router-dom';
import { PublicLayout } from './layouts/PublicLayout';
import { DashboardLayout } from './layouts/DashboardLayout';
import { RequireAuth } from './guards/RequireAuth';
import { RequireRole } from './guards/RequireRole';
import { RequireActive } from './guards/RequireActive';
import { LandingPage } from './pages/LandingPage';
import { PendingApprovalPage } from './pages/PendingApprovalPage';
import { LoginForm } from '../features/auth/LoginForm';
import { RegisterForm } from '../features/auth/RegisterForm';
import { ForgotPasswordForm } from '../features/auth/ForgotPasswordForm';
import { ResetPasswordForm } from '../features/auth/ResetPasswordForm';
import { DonorDashboard } from '../features/donor/DonorDashboard';
import { HospitalProfileScreen } from '../features/hospital/HospitalProfileScreen';
import { RequestListPage } from '../features/requests/RequestListPage';
import { CreateRequestForm } from '../features/requests/CreateRequestForm';
import { RequestDetailPage } from '../features/requests/RequestDetailPage';
import { HospitalLiveStatusPage } from '../features/requests/HospitalLiveStatusPage';
import { DonorInboxPage } from '../features/notifications/DonorInboxPage';
import { PendingOrganisationsQueue } from '../features/admin/PendingOrganisationsQueue';
import { InventoryScreen } from '../features/inventory/InventoryScreen';
import { AnalyticsDashboard } from '../features/analytics/AnalyticsDashboard';
import { PlanningPage } from '../features/forecasting/PlanningPage';
import { SimulationResultsPage } from '../features/experiments/SimulationResultsPage';

export const router = createBrowserRouter([
  // Public Routes
  {
    element: <PublicLayout />,
    children: [
      {
        path: '/',
        element: <LandingPage />,
      },
      {
        path: '/login',
        element: <LoginForm />,
      },
      {
        path: '/register',
        element: <RegisterForm />,
      },
      {
        path: '/forgot-password',
        element: <ForgotPasswordForm />,
      },
      {
        path: '/reset-password',
        element: <ResetPasswordForm />,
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
        element: <PendingApprovalPage />,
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
        element: <DonorDashboard />,
      },
      {
        path: 'inbox',
        element: <DonorInboxPage />,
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
        element: <HospitalProfileScreen />,
      },
      {
        path: 'requests',
        element: <RequestListPage />,
      },
      {
        path: 'requests/new',
        element: <CreateRequestForm />,
      },
      {
        path: 'requests/:id',
        element: <RequestDetailPage />,
      },
      {
        path: 'requests/:id/live',
        element: <HospitalLiveStatusPage />,
      },
      {
        path: 'inventory',
        element: <InventoryScreen />,
      },
      {
        path: 'planning',
        element: <PlanningPage />,
      },
      {
        path: 'experiments',
        element: <SimulationResultsPage />,
      },
      {
        path: 'analytics',
        element: <AnalyticsDashboard />,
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
        element: <PendingOrganisationsQueue />,
      },
      {
        path: 'analytics',
        element: <AnalyticsDashboard />,
      },
      {
        path: 'planning',
        element: <PlanningPage />,
      },
      {
        path: 'experiments',
        element: <SimulationResultsPage />,
      },
    ],
  },

  // Catch-all
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
]);
