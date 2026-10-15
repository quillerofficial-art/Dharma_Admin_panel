import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

const AuthCallback: React.FC = () => {
  const navigate = useNavigate();
  const { checkSession, authError } = useAuth();
  const [statusMessage, setStatusMessage] = useState('Verifying administrator credentials...');

  useEffect(() => {
    let isMounted = true;

    const processAuth = async () => {
      try {
        // If OAuth returns a code in URL query params (PKCE flow)
        const params = new URLSearchParams(window.location.search);
        const code = params.get('code');

        if (code) {
          setStatusMessage('Completing secure exchange...');
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            console.error('Code exchange error:', error);
            if (isMounted) {
              navigate('/login', { replace: true });
            }
            return;
          }
        }

        // Verify session and check admin privileges
        setStatusMessage('Checking admin authorization...');
        const isAuthorized = await checkSession();

        if (!isMounted) return;

        if (isAuthorized) {
          navigate('/', { replace: true });
        } else {
          navigate('/login', { replace: true });
        }
      } catch (err) {
        console.error('Callback error:', err);
        if (isMounted) {
          navigate('/login', { replace: true });
        }
      }
    };

    processAuth();

    return () => {
      isMounted = false;
    };
  }, [checkSession, navigate]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white px-4">
      <div className="flex flex-col items-center max-w-sm text-center">
        {/* Dharma Emblem */}
        <div className="w-14 h-14 rounded-2xl bg-orange-50 border border-orange-200/80 flex items-center justify-center mb-6 shadow-xs">
          <svg className="w-8 h-8 text-orange-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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

        {/* Loading Spinner */}
        <div className="w-6 h-6 border-2 border-neutral-200 border-t-orange-600 rounded-full animate-spin mb-4" />

        <h2 className="text-lg font-semibold text-neutral-900 tracking-tight">
          Dharma Admin Console
        </h2>
        <p className="text-sm text-neutral-500 mt-1">
          {authError || statusMessage}
        </p>
      </div>
    </div>
  );
};

export default AuthCallback;
