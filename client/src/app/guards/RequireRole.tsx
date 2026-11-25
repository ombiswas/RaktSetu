import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth, type UserRole } from '../../features/auth/AuthContext';

interface RequireRoleProps {
  roles: UserRole[];
  children: React.ReactNode;
}

export const RequireRole: React.FC<RequireRoleProps> = ({ roles, children }) => {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!roles.includes(user.role)) {
    // Redirect to the role's appropriate home
    if (user.role === 'admin') return <Navigate to="/admin" replace />;
    if (user.role === 'hospital' || user.role === 'bloodbank')
      return <Navigate to="/hospital" replace />;
    return <Navigate to="/donor" replace />;
  }

  return <>{children}</>;
};
