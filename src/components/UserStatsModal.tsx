import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  BookOpen,
  Bookmark,
  Bell,
  Calendar,
  Shield,
  Activity,
  AlertCircle,
  RefreshCw,
  Clock,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { UserProfile, AdminUserStats } from '../types';

interface UserStatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
}

export const UserStatsModal: React.FC<UserStatsModalProps> = ({
  isOpen,
  onClose,
  user,
}) => {
  const [stats, setStats] = useState<AdminUserStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = async () => {
    if (!user) return;
    try {
      setLoading(true);
      setError(null);

      const { data, error: rpcError } = await supabase.rpc('admin_user_stats', {
        p_user_id: user.id,
      });

      if (rpcError) throw rpcError;

      const raw = Array.isArray(data) ? data[0] : data;
      setStats({
        total_reads: Number(raw?.total_reads ?? raw?.reads_count ?? raw?.reads ?? 0),
        saved_count: Number(raw?.saved_count ?? raw?.total_saves ?? raw?.saves_count ?? raw?.saves ?? 0),
        unread_notifications: Number(raw?.unread_notifications ?? raw?.unread_count ?? raw?.notifications_unread ?? 0),
        ...raw,
      });
    } catch (err: any) {
      console.error('Error fetching admin_user_stats:', err);
      setError(err.message || 'Failed to load learner engagement stats.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && user) {
      fetchStats();
    } else {
      setStats(null);
      setError(null);
    }
  }, [isOpen, user]);

  if (!isOpen || !user) return null;

  const initial = (user.full_name || user.email || 'U').charAt(0).toUpperCase();
  const isAdmin = user.role === 'admin';
  const isActive = user.status?.toLowerCase() === 'active';

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-lg w-full border border-neutral-200 shadow-xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-200/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center border border-orange-200">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-neutral-900">
                Learner Engagement Stats
              </h2>
              <p className="text-xs text-neutral-500">
                Live statistics from <code className="font-mono text-neutral-700 bg-neutral-100 px-1 py-0.2 rounded text-[10px]">admin_user_stats(p_user_id)</code>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-neutral-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5">
          {/* User Profile Summary Card */}
          <div className="p-4 rounded-xl bg-neutral-50/80 border border-neutral-200/80 flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-orange-100 text-orange-700 font-bold text-sm flex items-center justify-center shrink-0 border border-orange-200">
                {initial}
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-neutral-900 block truncate text-sm">
                  {user.full_name || 'Anonymous Learner'}
                </span>
                <span className="text-xs text-neutral-400 block truncate">
                  {user.email || 'No email attached'}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1.5 shrink-0 ml-3">
              <div className="flex items-center gap-1.5">
                {isAdmin ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    <Shield className="w-2.5 h-2.5 text-emerald-600" />
                    Admin
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-neutral-200/80 text-neutral-700">
                    User
                  </span>
                )}

                {isActive ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Active
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-neutral-100 text-neutral-600 border border-neutral-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-neutral-400" />
                    {user.status || 'Disabled'}
                  </span>
                )}
              </div>

              <span className="text-[10px] text-neutral-400">
                Joined: {formatDate(user.created_at)}
              </span>
            </div>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={fetchStats}
                className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* 3 Metrics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* 1. Total Reads */}
            <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs hover:border-neutral-300 transition-all">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-neutral-500">Total Reads</span>
                <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center">
                  <BookOpen className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="text-2xl font-bold tracking-tight text-neutral-900">
                {loading ? (
                  <div className="h-7 w-12 bg-neutral-200 rounded animate-pulse" />
                ) : (
                  (stats?.total_reads ?? 0).toLocaleString()
                )}
              </div>
              <p className="text-[10px] text-neutral-400 mt-1">Shlokas & stories read</p>
            </div>

            {/* 2. Saved Count */}
            <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs hover:border-neutral-300 transition-all">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-neutral-500">Saved Items</span>
                <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center">
                  <Bookmark className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="text-2xl font-bold tracking-tight text-neutral-900">
                {loading ? (
                  <div className="h-7 w-12 bg-neutral-200 rounded animate-pulse" />
                ) : (
                  (stats?.saved_count ?? 0).toLocaleString()
                )}
              </div>
              <p className="text-[10px] text-neutral-400 mt-1">Bookmarked in library</p>
            </div>

            {/* 3. Unread Notifications */}
            <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs hover:border-neutral-300 transition-all">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-neutral-500">Unread Alerts</span>
                <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 border border-purple-200 flex items-center justify-center">
                  <Bell className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="text-2xl font-bold tracking-tight text-neutral-900">
                {loading ? (
                  <div className="h-7 w-12 bg-neutral-200 rounded animate-pulse" />
                ) : (
                  (stats?.unread_notifications ?? 0).toLocaleString()
                )}
              </div>
              <p className="text-[10px] text-neutral-400 mt-1">Pending user inbox</p>
            </div>
          </div>

          {/* Metadata details */}
          <div className="p-3 bg-neutral-50 rounded-lg border border-neutral-200/70 text-xs text-neutral-500 space-y-1">
            <div className="flex justify-between">
              <span>App Language:</span>
              <span className="font-semibold text-neutral-700 uppercase font-mono">
                {user.app_language || 'EN'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>User ID:</span>
              <span className="font-mono text-[11px] text-neutral-600 truncate max-w-[200px]">
                {user.id}
              </span>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-neutral-50/80 border-t border-neutral-200/80 flex items-center justify-between">
          <button
            type="button"
            onClick={fetchStats}
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-xs text-neutral-600 hover:text-neutral-900 font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Stats</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-neutral-700 bg-white hover:bg-neutral-100 border border-neutral-300 rounded-lg transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
