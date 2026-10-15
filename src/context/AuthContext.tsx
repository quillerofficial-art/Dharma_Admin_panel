import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import type { User as SupabaseUser } from '@supabase/supabase-js';

export interface AdminProfile {
  id: string;
  role: string;
  status: string;
  full_name?: string;
  email?: string;
  avatar_url?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

interface AuthContextType {
  user: SupabaseUser | null;
  profile: AdminProfile | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
  checkSession: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const verifyAdminAccess = useCallback(async (userId: string): Promise<{ authorized: boolean; profile?: AdminProfile; error?: string }> => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        console.error('Error querying profiles:', error);
        return { authorized: false, error: 'Database error verifying administrator account.' };
      }

      if (!data) {
        return { authorized: false, error: 'Access denied: Profile not found in Dharma records.' };
      }

      // Check role = 'admin' AND status = 'active'
      const hasAdminRole = data.role === 'admin';
      const isActive = data.status === 'active';

      if (!hasAdminRole) {
        return { authorized: false, error: 'Access denied: Administrator privileges required.' };
      }

      if (!isActive) {
        return { authorized: false, error: 'Access denied: Administrator account is inactive or suspended.' };
      }

      return { authorized: true, profile: data as AdminProfile };
    } catch (err: any) {
      console.error('Authorization verification exception:', err);
      return { authorized: false, error: err.message || 'Authorization check failed.' };
    }
  }, []);

  const handleAuthenticatedUser = useCallback(async (currentUser: SupabaseUser) => {
    const result = await verifyAdminAccess(currentUser.id);
    if (result.authorized && result.profile) {
      setUser(currentUser);
      setProfile(result.profile);
      setIsAdmin(true);
      setAuthError(null);
      return true;
    } else {
      // Non-admin / disabled user:
      // Access denied, Sign out, Return to login
      console.warn('User unauthorized for admin panel:', result.error);
      await supabase.auth.signOut();
      setUser(null);
      setProfile(null);
      setIsAdmin(false);
      setAuthError(result.error || 'Access denied: Active administrator permissions required.');
      return false;
    }
  }, [verifyAdminAccess]);

  const checkSession = useCallback(async (): Promise<boolean> => {
    try {
      setLoading(true);
      const { data: { session }, error } = await supabase.auth.getSession();
      if (error) throw error;

      if (session?.user) {
        return await handleAuthenticatedUser(session.user);
      } else {
        setUser(null);
        setProfile(null);
        setIsAdmin(false);
        return false;
      }
    } catch (err: any) {
      console.error('Error checking Supabase session:', err);
      setUser(null);
      setProfile(null);
      setIsAdmin(false);
      return false;
    } finally {
      setLoading(false);
    }
  }, [handleAuthenticatedUser]);

  useEffect(() => {
    let mounted = true;

    // Initial check
    checkSession();

    // Listen for auth state changes
    const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;

      if (event === 'SIGNED_OUT' || !session) {
        setUser(null);
        setProfile(null);
        setIsAdmin(false);
        setLoading(false);
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        if (session.user) {
          await handleAuthenticatedUser(session.user);
        }
        if (mounted) {
          setLoading(false);
        }
      }
    });

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [checkSession, handleAuthenticatedUser]);

  const signInWithGoogle = async () => {
    clearAuthError();
    const redirectUrl = `${window.location.origin}/auth/callback`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl,
      },
    });

    if (error) {
      setAuthError(error.message);
      throw error;
    }
  };

  const signInWithPassword = async (email: string, password: string): Promise<boolean> => {
    clearAuthError();
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        let friendlyMessage = 'Authentication failed. Please check your credentials and try again.';
        const msg = error.message.toLowerCase();
        if (
          msg.includes('invalid login credentials') ||
          msg.includes('invalid_grant') ||
          msg.includes('invalid email or password') ||
          msg.includes('user not found')
        ) {
          friendlyMessage = 'Invalid email or password. Please verify your credentials and try again.';
        } else if (msg.includes('disabled') || msg.includes('suspended')) {
          friendlyMessage = 'Your account has been disabled. Please contact the administrator.';
        } else if (msg.includes('rate limit') || msg.includes('too many requests')) {
          friendlyMessage = 'Too many failed login attempts. Please wait a few moments and try again.';
        } else if (msg.includes('email not confirmed')) {
          friendlyMessage = 'Email address not confirmed. Please check your inbox or contact the administrator.';
        }

        setAuthError(friendlyMessage);
        throw new Error(friendlyMessage);
      }

      if (data?.user) {
        return await handleAuthenticatedUser(data.user);
      }
      return false;
    } catch (err: any) {
      // Ensure state is updated with a user-friendly message
      const msg = err.message || 'Authentication failed. Please try again.';
      setAuthError(msg);
      throw err;
    }
  };

  const logout = async () => {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setUser(null);
      setProfile(null);
      setIsAdmin(false);
      setAuthError(null);
    }
  };

  const isAuthenticated = !!user && isAdmin;

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAuthenticated,
        isAdmin,
        loading,
        authError,
        signInWithGoogle,
        signInWithPassword,
        logout,
        clearAuthError,
        checkSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
