import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { http, setAccessToken } from '../../lib/http';

export type UserRole = 'donor' | 'hospital' | 'bloodbank' | 'admin';
export type UserStatus = 'active' | 'pending' | 'rejected' | 'suspended';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}

interface AuthResponse {
  user: User;
  accessToken: string;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (
    email: string,
    password: string,
    role: 'donor' | 'hospital' | 'bloodbank',
  ) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      // First attempt token refresh via httpOnly cookie
      const refreshRes = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });

      if (!refreshRes.ok) {
        setAccessToken(null);
        setUser(null);
        return null;
      }

      const refreshData = (await refreshRes.json()) as AuthResponse;
      setAccessToken(refreshData.accessToken);

      // Fetch latest profile state
      const meData = await http.get<{ user: User }>('/auth/me');
      setUser(meData.user);
      return meData.user;
    } catch {
      setAccessToken(null);
      setUser(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string): Promise<User> => {
    const data = await http.post<AuthResponse>('/auth/login', { email, password });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  };

  const register = async (
    email: string,
    password: string,
    role: 'donor' | 'hospital' | 'bloodbank',
  ): Promise<User> => {
    const data = await http.post<AuthResponse>('/auth/register', { email, password, role });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  };

  const logout = async (): Promise<void> => {
    try {
      await http.post('/auth/logout');
    } catch {
      // Ignore logout errors
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
