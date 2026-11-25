export interface AuthenticatedUser {
  id: string;
  email: string;
  role: 'donor' | 'hospital' | 'bloodbank' | 'admin';
  status: 'active' | 'pending' | 'rejected' | 'suspended';
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      user?: AuthenticatedUser;
    }
  }
}

export {};
