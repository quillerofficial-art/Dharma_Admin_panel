import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ShieldAlert, Mail, Lock, Eye, EyeOff, Loader2 } from 'lucide-react';

const Login: React.FC = () => {
  const { signInWithGoogle, signInWithPassword, isAuthenticated, authError, clearAuthError } = useAuth();
  
  // State for email & password form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  
  // Loading & error states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loginMethod, setLoginMethod] = useState<'google' | 'password' | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  
  const navigate = useNavigate();

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  // Handle Google Login
  const handleGoogleLogin = async () => {
    setLocalError(null);
    clearAuthError();
    setIsSubmitting(true);
    setLoginMethod('google');
    try {
      await signInWithGoogle();
      // Browser will redirect to Google OAuth consent
    } catch (err: any) {
      console.error('Google Sign-in failed:', err);
      setLocalError(err.message || 'Failed to initiate Google sign-in. Please try again.');
      setIsSubmitting(false);
      setLoginMethod(null);
    }
  };

  // Handle Email + Password Login
  const handleEmailPasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setLocalError('Please enter both your email and password.');
      return;
    }

    setIsSubmitting(true);
    setLoginMethod('password');

    try {
      const success = await signInWithPassword(trimmedEmail, password);
      if (success) {
        navigate('/', { replace: true });
      }
    } catch (err: any) {
      console.error('Email/Password Sign-in failed:', err);
      // User-friendly message already mapped by AuthContext or fallback
      setLocalError(err.message || 'Authentication failed. Please check your credentials and try again.');
    } finally {
      setIsSubmitting(false);
      setLoginMethod(null);
    }
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-[#fafafa] flex flex-col justify-between items-center px-4 py-8 antialiased selection:bg-orange-100 selection:text-orange-900">
      {/* Top Header Notice */}
      <div className="w-full max-w-5xl flex justify-between items-center text-xs text-neutral-500 font-medium">
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
          Dharma Platform Services Online
        </span>
        <span>Internal Access Only</span>
      </div>

      {/* Main Login Card */}
      <div className="w-full max-w-md my-auto">
        <div className="bg-white rounded-2xl border border-neutral-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] p-8 sm:p-10">
          
          {/* Dharma Emblem & Title */}
          <div className="flex flex-col items-center text-center mb-7">
            <div className="w-14 h-14 rounded-2xl bg-orange-50 border border-orange-200/70 flex items-center justify-center mb-5 text-orange-600 shadow-xs">
              {/* Dharma Wheel / Chakra Icon */}
              <svg 
                className="w-8 h-8" 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke="currentColor" 
                strokeWidth="2" 
                strokeLinecap="round" 
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <circle cx="12" cy="12" r="4" />
                <line x1="12" y1="2" x2="12" y2="8" />
                <line x1="12" y1="16" x2="12" y2="22" />
                <line x1="2" y1="12" x2="8" y2="12" />
                <line x1="16" y1="12" x2="22" y2="12" />
                <line x1="4.93" y1="4.93" x2="9.17" y2="9.17" />
                <line x1="14.83" y1="14.83" x2="19.07" y2="19.07" />
                <line x1="14.83" y1="9.17" x2="19.07" y2="4.93" />
                <line x1="4.93" y1="19.07" x2="9.17" y2="14.83" />
              </svg>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
              Dharma Admin
            </h1>
            <p className="text-sm text-neutral-500 mt-1.5 max-w-xs">
              Management portal for the Dharma Hindu learning platform
            </p>
          </div>

          {/* Access / Authentication Error Message */}
          {displayedError && (
            <div className="mb-6 p-4 rounded-xl bg-red-50/90 border border-red-200 text-red-800 text-sm flex items-start gap-3 animate-in fade-in duration-150">
              <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold text-red-900">Access Denied</p>
                <p className="text-red-700 text-xs mt-0.5 leading-relaxed">
                  {displayedError}
                </p>
              </div>
            </div>
          )}

          {/* Method 1: Continue with Google (Existing Preserved) */}
          <div>
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-3 px-5 py-3 bg-white hover:bg-neutral-50 active:bg-neutral-100 text-neutral-800 font-semibold text-sm rounded-xl border border-neutral-300 shadow-xs hover:border-neutral-400 transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            >
              {isSubmitting && loginMethod === 'google' ? (
                <Loader2 className="w-5 h-5 animate-spin text-neutral-600" />
              ) : (
                /* Google G Logo */
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
              )}
              <span>
                {isSubmitting && loginMethod === 'google'
                  ? 'Connecting with Google...'
                  : 'Continue with Google'}
              </span>
            </button>
          </div>

          {/* Divider */}
          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-neutral-200" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-white px-3 text-neutral-400 font-medium tracking-wider">
                Or sign in with email
              </span>
            </div>
          </div>

          {/* Method 2: Email + Password Form */}
          <form onSubmit={handleEmailPasswordLogin} className="space-y-4">
            {/* Email Input */}
            <div>
              <label 
                htmlFor="admin-email" 
                className="block text-xs font-semibold text-neutral-700 mb-1.5"
              >
                Administrator Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@dharma.org"
                  disabled={isSubmitting}
                  required
                  autoComplete="email"
                  className="w-full pl-10 pr-3 py-2.5 text-xs bg-neutral-50 hover:bg-neutral-100/50 focus:bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
            </div>

            {/* Password Input */}
            <div>
              <label 
                htmlFor="admin-password" 
                className="block text-xs font-semibold text-neutral-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  disabled={isSubmitting}
                  required
                  autoComplete="current-password"
                  className="w-full pl-10 pr-10 py-2.5 text-xs bg-neutral-50 hover:bg-neutral-100/50 focus:bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={isSubmitting}
                  tabIndex={-1}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-neutral-400 hover:text-neutral-600 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-1">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 px-5 py-3 bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white font-semibold text-sm rounded-xl shadow-xs transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus:ring-2 focus:ring-orange-500/30"
              >
                {isSubmitting && loginMethod === 'password' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <span>Sign In</span>
                )}
              </button>
            </div>
          </form>

          {/* Security / Role Notice */}
          <div className="mt-8 pt-6 border-t border-neutral-100 flex flex-col items-center text-center">
            <p className="text-xs text-neutral-500 leading-relaxed">
              Restricted to verified administrators with active role in <code className="font-mono text-neutral-700 bg-neutral-100 px-1.5 py-0.5 rounded text-[11px]">public.profiles</code>.
            </p>
          </div>
        </div>
      </div>

      {/* Footer Info */}
      <footer className="w-full max-w-md text-center text-xs text-neutral-400 py-2">
        <p>&copy; {new Date().getFullYear()} Dharma App Platform. All rights reserved.</p>
      </footer>
    </div>
  );
};

export default Login;
