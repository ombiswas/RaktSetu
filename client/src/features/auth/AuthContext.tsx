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

const SESSION_HINT_KEY = 'raktsetu_session_active';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    // Avoid speculative network requests if user has never logged in on this browser
    if (typeof window !== 'undefined' && !localStorage.getItem(SESSION_HINT_KEY)) {
      setAccessToken(null);
      setUser(null);
      setIsLoading(false);
      return null;
    }

    try {
      // First attempt token refresh via httpOnly cookie
      const refreshRes = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });

      if (!refreshRes.ok) {
        if (typeof window !== 'undefined') {
          localStorage.removeItem(SESSION_HINT_KEY);
        }
        setAccessToken(null);
        setUser(null);
        return null;
      }

      const refreshData = (await refreshRes.json()) as AuthResponse;
      setAccessToken(refreshData.accessToken);
      if (typeof window !== 'undefined') {
        localStorage.setItem(SESSION_HINT_KEY, 'true');
      }

      // Fetch latest profile state
      const meData = await http.get<{ user: User }>('/auth/me');
      setUser(meData.user);
      return meData.user;
    } catch {
      if (typeof window !== 'undefined') {
        localStorage.removeItem(SESSION_HINT_KEY);
      }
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
    if (typeof window !== 'undefined') {
      localStorage.setItem(SESSION_HINT_KEY, 'true');
    }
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
    if (typeof window !== 'undefined') {
      localStorage.setItem(SESSION_HINT_KEY, 'true');
    }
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
      if (typeof window !== 'undefined') {
        localStorage.removeItem(SESSION_HINT_KEY);
      }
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
