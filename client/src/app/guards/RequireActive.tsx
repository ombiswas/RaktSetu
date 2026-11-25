import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';

export const RequireActive: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Pending institutional users must wait for admin verification
  if (user.status === 'pending') {
    return <Navigate to="/pending-approval" replace />;
  }

  return <>{children}</>;
};
