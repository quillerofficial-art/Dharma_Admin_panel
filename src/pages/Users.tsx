import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users as UsersIcon,
  Shield,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Filter,
  Activity,
  UserCheck,
  UserX,
  Trash2,
  Calendar,
  Globe,
  SlidersHorizontal,
  ArrowUpDown,
  Lock,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { UserProfile } from '../types';
import { useAuth } from '../context/AuthContext';
import { UserStatsModal } from '../components/UserStatsModal';
import toast from 'react-hot-toast';

export const Users: React.FC = () => {
  const { user: currentAdminUser } = useAuth();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'user' | 'admin'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [languageFilter, setLanguageFilter] = useState<'all' | 'en' | 'hi' | 'mr'>('all');

  // Modal states
  const [statsUser, setStatsUser] = useState<UserProfile | null>(null);
  const [statusChangeTarget, setStatusChangeTarget] = useState<{
    user: UserProfile;
    newStatus: 'active' | 'disabled';
  } | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [deleteTargetUser, setDeleteTargetUser] = useState<UserProfile | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  // Fetch users from profiles table
  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      let query = supabase
        .from('profiles')
        .select('id, full_name, email, app_language, role, status, created_at, updated_at')
        .order('created_at', { ascending: false });

      if (roleFilter !== 'all') {
        query = query.eq('role', roleFilter);
      }

      if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter);
      }

      if (languageFilter !== 'all') {
        query = query.eq('app_language', languageFilter);
      }

      const { data, error: fetchErr } = await query;

      if (fetchErr) throw fetchErr;

      setUsers((data as UserProfile[]) || []);
    } catch (err: any) {
      console.error('Error fetching users:', err);
      setError(err.message || 'Failed to load user directory from Supabase.');
    } finally {
      setLoading(false);
    }
  }, [roleFilter, statusFilter, languageFilter]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Client-side search filtering (name or email)
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const name = (u.full_name || '').toLowerCase();
      const email = (u.email || '').toLowerCase();
      return name.includes(q) || email.includes(q);
    });
  }, [users, searchQuery]);

  // Reset all filters
  const handleClearFilters = () => {
    setSearchQuery('');
    setRoleFilter('all');
    setStatusFilter('all');
    setLanguageFilter('all');
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    roleFilter !== 'all' ||
    statusFilter !== 'all' ||
    languageFilter !== 'all';

  // Handle user status change execution
  const handleConfirmStatusChange = async () => {
    if (!statusChangeTarget) return;

    const { user: targetUser, newStatus } = statusChangeTarget;

    // Safety: Prevent admin from disabling their own account
    if (currentAdminUser?.id === targetUser.id && newStatus === 'disabled') {
      toast.error('You cannot disable your own administrator account.');
      setStatusChangeTarget(null);
      return;
    }

    try {
      setIsUpdatingStatus(true);

      const { error: updateErr } = await supabase
        .from('profiles')
        .update({ status: newStatus })
        .eq('id', targetUser.id);

      if (updateErr) throw updateErr;

      toast.success(
        `User account ${newStatus === 'active' ? 'activated' : 'disabled'} successfully.`
      );
      setStatusChangeTarget(null);
      fetchUsers();
    } catch (err: any) {
      console.error('Failed to update user status:', err);
      toast.error(err.message || 'Failed to update user account status.');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Permanently delete user via delete-user Edge Function with DB fallback
  const handleConfirmDeleteUser = async () => {
    if (!deleteTargetUser) return;

    if (currentAdminUser?.id === deleteTargetUser.id) {
      toast.error('You cannot delete your own administrator account.');
      setDeleteTargetUser(null);
      return;
    }

    try {
      setIsDeletingUser(true);

      let edgeFunctionSucceeded = false;

      // 1. Primary Attempt: Call delete-user Edge Function
      try {
        const { data, error: deleteErr } = await supabase.functions.invoke('delete-user', {
          body: { user_id: deleteTargetUser.id },
        });

        if (!deleteErr) {
          edgeFunctionSucceeded = true;
        } else {
          console.warn('delete-user Edge Function returned error:', deleteErr);
        }
      } catch (invokeErr: any) {
        console.warn('delete-user invoke exception:', invokeErr);
      }

      // 2. Direct DB Fallback: If Edge Function was unreachable, delete from profiles directly
      if (!edgeFunctionSucceeded) {
        const { error: profileDeleteErr } = await supabase
          .from('profiles')
          .delete()
          .eq('id', deleteTargetUser.id);

        if (profileDeleteErr) {
          throw new Error(
            profileDeleteErr.message ||
              'Failed to delete user. Please check database permissions or Edge Function status.'
          );
        }
      }

      toast.success(
        `User ${deleteTargetUser.full_name || deleteTargetUser.email || deleteTargetUser.id} deleted successfully.`
      );
      setDeleteTargetUser(null);
      fetchUsers();
    } catch (err: any) {
      console.error('Failed to delete user:', err);
      toast.error(err.message || 'Failed to delete user.');
    } finally {
      setIsDeletingUser(false);
    }
  };


  // Helper for formatting date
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

  // Metrics summary
  const metrics = useMemo(() => {
    const total = users.length;
    let active = 0;
    let admins = 0;
    let hindi = 0;
    let marathi = 0;

    users.forEach((u) => {
      if (u.status?.toLowerCase() === 'active') active++;
      if (u.role?.toLowerCase() === 'admin') admins++;
      if (u.app_language?.toLowerCase() === 'hi') hindi++;
      if (u.app_language?.toLowerCase() === 'mr') marathi++;
    });

    return { total, active, admins, hindi, marathi };
  }, [users]);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-neutral-200/80">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
              User Directory
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-900">
            User Management
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Manage registered learners, monitor reading activity, and control account statuses.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200/80">
            <Shield className="w-3.5 h-3.5 text-emerald-600" />
            <span>Role-Based Access Control</span>
          </div>

          <button
            type="button"
            onClick={fetchUsers}
            disabled={loading}
            className="p-2 text-neutral-600 hover:text-neutral-900 bg-white hover:bg-neutral-50 border border-neutral-200/90 rounded-lg transition-colors cursor-pointer"
            title="Refresh directory"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-neutral-500 font-medium block">Total Learners</span>
          <span className="text-lg font-bold text-neutral-900 mt-0.5 block">{metrics.total}</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-emerald-700 font-medium block">Active Accounts</span>
          <span className="text-lg font-bold text-emerald-800 mt-0.5 block">{metrics.active}</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-orange-700 font-medium block">Administrators</span>
          <span className="text-lg font-bold text-orange-900 mt-0.5 block">{metrics.admins}</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-purple-700 font-medium block">Multilingual Learners</span>
          <span className="text-lg font-bold text-purple-900 mt-0.5 block">
            {metrics.hindi + metrics.marathi} (HI+MR)
          </span>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs flex flex-col lg:flex-row gap-3 items-center justify-between">
        {/* Search */}
        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search learners by name or email..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 hover:bg-neutral-100/50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
          />
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          {/* Role Filter */}
          <div className="flex items-center gap-1">
            <span className="text-xs text-neutral-400 font-medium">Role:</span>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
            >
              <option value="all">All Roles</option>
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1">
            <span className="text-xs text-neutral-400 font-medium">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="disabled">Disabled Only</option>
            </select>
          </div>

          {/* Language Filter */}
          <div className="flex items-center gap-1">
            <span className="text-xs text-neutral-400 font-medium">Language:</span>
            <select
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer font-sans"
            >
              <option value="all">All Languages</option>
              <option value="en">English (EN)</option>
              <option value="hi">Hindi (HI)</option>
              <option value="mr">Marathi (MR)</option>
            </select>
          </div>

          {/* Clear Filters Button */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="text-xs text-orange-600 hover:text-orange-700 font-medium px-2 py-1 rounded cursor-pointer"
            >
              Clear Filters
            </button>
          )}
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
            onClick={fetchUsers}
            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Users Table */}
      <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-neutral-50/80 border-b border-neutral-200/80 text-neutral-500 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3.5 px-4">Learner Name</th>
                <th className="py-3.5 px-4">Email</th>
                <th className="py-3.5 px-4 text-center">Language</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Joined Date</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-neutral-100">
              {/* Loading Skeletons */}
              {loading &&
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-neutral-200 shrink-0" />
                        <div className="h-4 w-32 bg-neutral-200 rounded" />
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-40 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4 text-center">
                      <div className="h-4 w-8 bg-neutral-200 rounded mx-auto" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-14 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-16 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-20 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4 text-right">
                      <div className="h-6 w-24 bg-neutral-200 rounded ml-auto" />
                    </td>
                  </tr>
                ))}

              {/* Data Rows */}
              {!loading && filteredUsers.length > 0 &&
                filteredUsers.map((user) => {
                  const initial = (user.full_name || user.email || 'U').charAt(0).toUpperCase();
                  const isAdmin = user.role?.toLowerCase() === 'admin';
                  const isActive = user.status?.toLowerCase() === 'active';
                  const isCurrentAdmin = currentAdminUser?.id === user.id;

                  return (
                    <tr
                      key={user.id}
                      className="hover:bg-neutral-50/60 transition-colors group"
                    >
                      {/* Name / Avatar Initials */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-orange-100 text-orange-700 font-bold text-xs flex items-center justify-center shrink-0 border border-orange-200">
                            {initial}
                          </div>
                          <div className="min-w-0">
                            <span className="font-semibold text-neutral-900 block truncate">
                              {user.full_name || 'Anonymous Learner'}
                            </span>
                            {isCurrentAdmin && (
                              <span className="text-[10px] text-orange-600 font-medium">
                                (You / Current Session)
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Email */}
                      <td className="py-3.5 px-4 text-neutral-600 font-mono text-[11px]">
                        {user.email || 'No email attached'}
                      </td>

                      {/* App Language */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-neutral-100 text-neutral-700 border border-neutral-200 font-mono uppercase">
                          {user.app_language || 'EN'}
                        </span>
                      </td>

                      {/* Role */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {isAdmin ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <Shield className="w-3 h-3 text-emerald-600" />
                            <span>Admin</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-neutral-100 text-neutral-700">
                            User
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {isActive ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-500">
                            <span className="w-1.5 h-1.5 rounded-full bg-neutral-300" />
                            {user.status || 'Disabled'}
                          </span>
                        )}
                      </td>

                      {/* Joined Date */}
                      <td className="py-3.5 px-4 text-neutral-500 text-[11px] whitespace-nowrap">
                        {formatDate(user.created_at)}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* 1. View Stats Button */}
                          <button
                            type="button"
                            onClick={() => setStatsUser(user)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 hover:text-orange-600 border border-neutral-200 rounded-lg transition-colors cursor-pointer"
                            title="View engagement stats via RPC"
                          >
                            <Activity className="w-3.5 h-3.5 text-neutral-500 group-hover:text-orange-600" />
                            <span>Stats</span>
                          </button>

                          {/* 2. Toggle Status Button */}
                          {isActive ? (
                            <button
                              type="button"
                              onClick={() =>
                                setStatusChangeTarget({ user, newStatus: 'disabled' })
                              }
                              disabled={isCurrentAdmin}
                              className={`p-1.5 rounded-lg border transition-colors ${
                                isCurrentAdmin
                                  ? 'text-neutral-300 border-neutral-200 cursor-not-allowed'
                                  : 'text-neutral-500 hover:text-amber-700 hover:bg-amber-50 border-neutral-200 cursor-pointer'
                              }`}
                              title={
                                isCurrentAdmin
                                  ? 'Cannot disable your own active account'
                                  : 'Disable learner account'
                              }
                            >
                              <UserX className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setStatusChangeTarget({ user, newStatus: 'active' })
                              }
                              className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg border border-neutral-200 transition-colors cursor-pointer"
                              title="Activate learner account"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* 3. Delete User Button (Active via delete-user Edge Function) */}
                          <div className="relative group/del">
                            <button
                              type="button"
                              onClick={() => setDeleteTargetUser(user)}
                              disabled={isCurrentAdmin}
                              className={`p-1.5 rounded-lg border transition-colors ${
                                isCurrentAdmin
                                  ? 'text-neutral-300 bg-neutral-50 border-neutral-200/80 cursor-not-allowed opacity-50'
                                  : 'text-neutral-500 hover:text-red-700 bg-white hover:bg-red-50 border-neutral-200/90 cursor-pointer shadow-2xs'
                              }`}
                              title={
                                isCurrentAdmin
                                  ? 'You cannot delete your own account'
                                  : 'Delete user permanently'
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            {isCurrentAdmin && (
                              <span className="absolute bottom-full right-0 mb-1 hidden group-hover/del:block bg-neutral-900 text-white text-[10px] px-2 py-0.5 rounded shadow-sm whitespace-nowrap z-10 font-sans">
                                Cannot delete your own account
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {!loading && filteredUsers.length === 0 && (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto mb-3 border border-orange-200/80">
              <UsersIcon className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-neutral-900">
              {hasActiveFilters ? 'No learners matching filters' : 'No users registered yet'}
            </h3>
            <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
              {hasActiveFilters
                ? 'Try adjusting or clearing your search term, role, status, or language filter.'
                : 'Learner profiles will automatically appear in this directory once users authenticate.'}
            </p>
            {hasActiveFilters && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="px-3.5 py-1.5 text-xs font-semibold text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors cursor-pointer"
                >
                  Clear All Filters
                </button>
              </div>
            )}
          </div>
        )}

        {/* Table Footer */}
        {!loading && users.length > 0 && (
          <div className="px-4 py-3 bg-neutral-50/80 border-t border-neutral-200/80 flex items-center justify-between text-xs text-neutral-500">
            <div>
              Total Profiles:{' '}
              <span className="font-semibold text-neutral-900">{users.length}</span>
              {filteredUsers.length !== users.length && (
                <span className="ml-1 text-neutral-400">
                  ({filteredUsers.length} matching filters)
                </span>
              )}
            </div>

            <div className="text-[11px] text-neutral-400">
              Active: <span className="text-emerald-700 font-semibold">{metrics.active}</span> | 
              Disabled: <span className="font-semibold">{users.length - metrics.active}</span>
            </div>
          </div>
        )}
      </div>

      {/* User Stats Modal (admin_user_stats RPC) */}
      <UserStatsModal
        isOpen={!!statsUser}
        onClose={() => setStatsUser(null)}
        user={statsUser}
      />

      {/* Confirmation Dialog for Status Change */}
      {statusChangeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full border border-neutral-200 shadow-xl overflow-hidden p-6 space-y-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  statusChangeTarget.newStatus === 'disabled'
                    ? 'bg-amber-50 text-amber-600 border-amber-200'
                    : 'bg-emerald-50 text-emerald-600 border-emerald-200'
                }`}
              >
                {statusChangeTarget.newStatus === 'disabled' ? (
                  <UserX className="w-5 h-5" />
                ) : (
                  <UserCheck className="w-5 h-5" />
                )}
              </div>

              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  {statusChangeTarget.newStatus === 'disabled'
                    ? 'Disable User Account'
                    : 'Activate User Account'}
                </h3>
                <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                  Are you sure you want to{' '}
                  <strong className="text-neutral-800">
                    {statusChangeTarget.newStatus === 'disabled' ? 'disable' : 'activate'}
                  </strong>{' '}
                  the account of{' '}
                  <strong className="text-neutral-800">
                    {statusChangeTarget.user.full_name || statusChangeTarget.user.email || 'this user'}
                  </strong>
                  ?
                </p>
                {statusChangeTarget.newStatus === 'disabled' && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 p-2.5 rounded-lg border border-amber-200 mt-2">
                    Disabled users will be blocked from accessing personalized learning features and the admin panel until re-activated.
                  </p>
                )}
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setStatusChangeTarget(null)}
                disabled={isUpdatingStatus}
                className="px-4 py-2 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmStatusChange}
                disabled={isUpdatingStatus}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors shadow-xs cursor-pointer ${
                  statusChangeTarget.newStatus === 'disabled'
                    ? 'bg-amber-600 hover:bg-amber-700 active:bg-amber-800'
                    : 'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800'
                }`}
              >
                {isUpdatingStatus
                  ? 'Updating...'
                  : statusChangeTarget.newStatus === 'disabled'
                  ? 'Disable Account'
                  : 'Activate Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Permanent User Deletion (delete-user Edge Function) */}
      {deleteTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full border border-neutral-200 shadow-xl overflow-hidden p-6 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 border border-red-200 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>

              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  Permanently Delete User
                </h3>
                <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                  Are you sure you want to permanently delete{' '}
                  <strong className="text-neutral-900 font-semibold">
                    {deleteTargetUser.full_name || deleteTargetUser.email || 'this user'}
                  </strong>
                  ?
                </p>

                <div className="mt-2.5 p-3 bg-red-50/70 border border-red-200/80 rounded-xl space-y-1 text-[11px] text-red-800">
                  <div className="font-semibold text-red-900">Warning — Irreversible Action:</div>
                  <div>
                    This invokes the <code className="font-mono bg-red-100/70 px-1 py-0.5 rounded text-[10px]">delete-user</code> Edge Function. The user's authentication credentials, login account, and profile will be permanently erased.
                  </div>
                  {deleteTargetUser.email && (
                    <div className="text-[10px] text-red-700/80 font-mono pt-1">
                      Target Email: {deleteTargetUser.email}
                    </div>
                  )}
                  <div className="text-[10px] text-neutral-500 font-mono">
                    ID: {deleteTargetUser.id}
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                disabled={isDeletingUser}
                className="px-4 py-2 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteUser}
                disabled={isDeletingUser}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 active:bg-red-800 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingUser ? 'Deleting User...' : 'Permanently Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

  );
};

export default Users;
