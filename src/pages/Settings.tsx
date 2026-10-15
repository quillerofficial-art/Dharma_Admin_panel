import React, { useState, useEffect, useCallback } from 'react';
import {
  Settings as SettingsIcon,
  Shield,
  ShieldAlert,
  User,
  Mail,
  Globe,
  Calendar,
  Save,
  UserPlus,
  Search,
  CheckCircle2,
  X,
  AlertCircle,
  RefreshCw,
  Key,
  Database,
  ArrowRight,
  UserMinus,
  Lock,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { UserProfile } from '../types';
import toast from 'react-hot-toast';

export const Settings: React.FC = () => {
  const { user, profile: authProfile, checkSession } = useAuth();

  // Current admin profile form state
  const [fullName, setFullName] = useState('');
  const [appLanguage, setAppLanguage] = useState<'en' | 'hi' | 'mr'>('en');
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileData, setProfileData] = useState<UserProfile | null>(null);

  // Administrators list state
  const [admins, setAdmins] = useState<UserProfile[]>([]);
  const [adminsLoading, setAdminsLoading] = useState(true);
  const [adminsError, setAdminsError] = useState<string | null>(null);
  const [adminSearch, setAdminSearch] = useState('');

  // Add Admin modal state
  const [isAddAdminOpen, setIsAddAdminOpen] = useState(false);
  const [candidateUsers, setCandidateUsers] = useState<UserProfile[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [selectedCandidate, setSelectedCandidate] = useState<UserProfile | null>(null);
  const [isPromoting, setIsPromoting] = useState(false);

  // Demote Admin modal state
  const [adminToDemote, setAdminToDemote] = useState<UserProfile | null>(null);
  const [isDemoting, setIsDemoting] = useState(false);

  // Load current user profile from database
  const loadCurrentProfile = useCallback(async () => {
    if (!user?.id) return;
    try {
      setProfileLoading(true);
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (error) throw error;

      if (data) {
        setProfileData(data as UserProfile);
        setFullName(data.full_name || '');
        setAppLanguage((data.app_language as 'en' | 'hi' | 'mr') || 'en');
      }
    } catch (err: any) {
      console.error('Error fetching admin profile:', err);
      // Fallback to auth profile if available
      if (authProfile) {
        setProfileData(authProfile as any);
        setFullName(authProfile.full_name || '');
        setAppLanguage((authProfile.app_language as any) || 'en');
      }
    } finally {
      setProfileLoading(false);
    }
  }, [user?.id, authProfile]);

  // Load all active administrators
  const loadAdmins = useCallback(async () => {
    try {
      setAdminsLoading(true);
      setAdminsError(null);

      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, app_language, role, status, created_at, updated_at')
        .eq('role', 'admin')
        .order('created_at', { ascending: false });

      if (error) throw error;

      setAdmins((data as UserProfile[]) || []);
    } catch (err: any) {
      console.error('Error loading administrators:', err);
      setAdminsError(err.message || 'Failed to load administrator accounts.');
    } finally {
      setAdminsLoading(false);
    }
  }, []);

  // Load candidate users (active, non-admin) for promotion
  const loadCandidateUsers = useCallback(async () => {
    try {
      setCandidatesLoading(true);
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, app_language, role, status, created_at')
        .neq('role', 'admin')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) throw error;

      setCandidateUsers((data as UserProfile[]) || []);
    } catch (err: any) {
      console.error('Error loading candidate users for admin promotion:', err);
      toast.error('Failed to load eligible users.');
    } finally {
      setCandidatesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCurrentProfile();
    loadAdmins();
  }, [loadCurrentProfile, loadAdmins]);

  // Save current admin profile edits (full_name and app_language only)
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;

    try {
      setProfileSaving(true);

      const updates = {
        full_name: fullName.trim() || null,
        app_language: appLanguage,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.id);

      if (error) throw error;

      toast.success('Profile updated successfully');
      await loadCurrentProfile();
      await checkSession();
    } catch (err: any) {
      console.error('Error saving profile:', err);
      toast.error(err.message || 'Failed to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  // Promote Candidate to Admin
  const handleConfirmPromote = async () => {
    if (!selectedCandidate) return;

    try {
      setIsPromoting(true);

      const { error } = await supabase
        .from('profiles')
        .update({
          role: 'admin',
          updated_at: new Date().toISOString(),
        })
        .eq('id', selectedCandidate.id);

      if (error) throw error;

      toast.success(
        `${selectedCandidate.full_name || selectedCandidate.email} promoted to Administrator!`
      );
      setIsAddAdminOpen(false);
      setSelectedCandidate(null);
      await loadAdmins();
    } catch (err: any) {
      console.error('Error promoting user to admin:', err);
      toast.error(err.message || 'Failed to assign administrator role.');
    } finally {
      setIsPromoting(false);
    }
  };

  // Demote Admin to Regular User
  const handleConfirmDemote = async () => {
    if (!adminToDemote) return;

    if (adminToDemote.id === user?.id) {
      toast.error('You cannot demote your own administrator account.');
      setAdminToDemote(null);
      return;
    }

    try {
      setIsDemoting(true);

      const { error } = await supabase
        .from('profiles')
        .update({
          role: 'user',
          updated_at: new Date().toISOString(),
        })
        .eq('id', adminToDemote.id);

      if (error) throw error;

      toast.success(
        `Administrator privileges revoked for ${adminToDemote.full_name || adminToDemote.email}.`
      );
      setAdminToDemote(null);
      await loadAdmins();
    } catch (err: any) {
      console.error('Error revoking admin privileges:', err);
      toast.error(err.message || 'Failed to revoke administrator role.');
    } finally {
      setIsDemoting(false);
    }
  };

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

  // Filtered lists
  const filteredAdmins = admins.filter((a) => {
    if (!adminSearch.trim()) return true;
    const q = adminSearch.toLowerCase().trim();
    return (
      (a.full_name || '').toLowerCase().includes(q) ||
      (a.email || '').toLowerCase().includes(q)
    );
  });

  const filteredCandidates = candidateUsers.filter((u) => {
    if (!candidateSearch.trim()) return true;
    const q = candidateSearch.toLowerCase().trim();
    return (
      (u.full_name || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8 pb-14">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-neutral-200/80">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
              System Configuration
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-900">
            Platform Settings & Administrators
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Manage your personal profile, preferred language, and access control for system administrators.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200/80">
          <Shield className="w-3.5 h-3.5 text-emerald-600" />
          <span>Role-Based Access Control Active</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Admin Profile Card (1 col) */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-6 shadow-2xs">
            <div className="flex items-center gap-3 pb-5 border-b border-neutral-100">
              <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 border border-orange-200/70 flex items-center justify-center font-bold text-base shadow-xs">
                {(fullName || user?.email || 'A').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-neutral-900 truncate">
                  {fullName || 'Administrator'}
                </h2>
                <span className="text-[11px] text-neutral-400 font-mono block truncate">
                  {profileData?.email || user?.email || '—'}
                </span>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    Active Admin
                  </span>
                </div>
              </div>
            </div>

            {/* Profile Edit Form */}
            <form onSubmit={handleSaveProfile} className="pt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your name"
                    disabled={profileLoading || profileSaving}
                    required
                    className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 hover:bg-neutral-100/50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  App Language
                </label>
                <div className="relative">
                  <Globe className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={appLanguage}
                    onChange={(e) => setAppLanguage(e.target.value as any)}
                    disabled={profileLoading || profileSaving}
                    className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 hover:bg-neutral-100/50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer font-sans"
                  >
                    <option value="en">English (EN)</option>
                    <option value="hi">Hindi — हिन्दी (HI)</option>
                    <option value="mr">Marathi — मराठी (MR)</option>
                  </select>
                </div>
              </div>

              {/* Read-only System Metadata */}
              <div className="pt-3 border-t border-neutral-100 space-y-2.5 text-xs text-neutral-500">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-neutral-400">
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email:</span>
                  </span>
                  <span className="font-mono text-[11px] text-neutral-800 truncate max-w-[170px]">
                    {profileData?.email || user?.email || '—'}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-neutral-400">
                    <Shield className="w-3.5 h-3.5" />
                    <span>Role:</span>
                  </span>
                  <span className="font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[10px] border border-emerald-200">
                    {profileData?.role || 'admin'}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-neutral-400">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Status:</span>
                  </span>
                  <span className="font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[10px] border border-emerald-200">
                    {profileData?.status || 'active'}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-neutral-400">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Registered:</span>
                  </span>
                  <span className="text-[11px] text-neutral-700">
                    {formatDate(profileData?.created_at)}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-neutral-400 text-[10px]">User ID:</span>
                  <span className="font-mono text-[10px] text-neutral-500 truncate max-w-[150px]">
                    {user?.id}
                  </span>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={profileLoading || profileSaving}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{profileSaving ? 'Saving Changes...' : 'Save Profile'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Database & Security Architecture Card */}
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-5 shadow-2xs space-y-3">
            <span className="text-xs font-bold text-neutral-800 uppercase tracking-wider flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-orange-600" />
              <span>Database Architecture</span>
            </span>

            <div className="text-xs space-y-2 text-neutral-600">
              <div className="flex justify-between py-1.5 border-b border-neutral-100">
                <span className="text-neutral-400">Security Mode</span>
                <span className="font-semibold text-emerald-800">PostgreSQL RLS</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-neutral-100">
                <span className="text-neutral-400">Client Access</span>
                <span className="font-semibold text-neutral-800">Browser Anon Client</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-neutral-100">
                <span className="text-neutral-400">Service Role Key</span>
                <span className="font-mono text-[11px] text-neutral-500">Exempt from Frontend</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-neutral-400">Auth Providers</span>
                <span className="font-medium text-neutral-800">Google OAuth & Password</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Active Administrators Management (2 cols) */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-6 shadow-2xs space-y-5">
            {/* Administrators Header & Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-neutral-200/80">
              <div>
                <h2 className="text-base font-bold text-neutral-900 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-orange-600" />
                  <span>Designated Administrators</span>
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Users holding <code className="font-mono text-neutral-700 bg-neutral-100 px-1 py-0.5 rounded text-[11px]">role = 'admin'</code> in Dharma records
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadAdmins}
                  disabled={adminsLoading}
                  className="p-2 text-neutral-600 hover:text-neutral-900 bg-white hover:bg-neutral-50 border border-neutral-200/90 rounded-lg transition-colors cursor-pointer"
                  title="Refresh admin list"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${adminsLoading ? 'animate-spin' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedCandidate(null);
                    setCandidateSearch('');
                    loadCandidateUsers();
                    setIsAddAdminOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Admin</span>
                </button>
              </div>
            </div>

            {/* Admin Search Bar */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={adminSearch}
                onChange={(e) => setAdminSearch(e.target.value)}
                placeholder="Search administrators by name or email..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-neutral-50 hover:bg-neutral-100/50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
              />
            </div>

            {/* Error state */}
            {adminsError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{adminsError}</span>
                </div>
                <button
                  type="button"
                  onClick={loadAdmins}
                  className="font-semibold text-red-700 hover:underline cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Admins Table */}
            <div className="overflow-x-auto rounded-xl border border-neutral-200/80">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-neutral-50/80 border-b border-neutral-200/80 text-neutral-500 font-semibold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">Administrator</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4 text-center">Language</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Granted On</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-neutral-100">
                  {adminsLoading &&
                    Array.from({ length: 3 }).map((_, i) => (
                      <tr key={i} className="animate-pulse">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-neutral-200" />
                            <div className="h-4 w-28 bg-neutral-200 rounded" />
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="h-4 w-36 bg-neutral-200 rounded" />
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="h-4 w-8 bg-neutral-200 rounded mx-auto" />
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="h-4 w-14 bg-neutral-200 rounded" />
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="h-4 w-20 bg-neutral-200 rounded" />
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="h-6 w-16 bg-neutral-200 rounded ml-auto" />
                        </td>
                      </tr>
                    ))}

                  {!adminsLoading && filteredAdmins.length > 0 &&
                    filteredAdmins.map((admin) => {
                      const isCurrentAdmin = admin.id === user?.id;
                      const initial = (admin.full_name || admin.email || 'A')
                        .charAt(0)
                        .toUpperCase();

                      return (
                        <tr
                          key={admin.id}
                          className="hover:bg-neutral-50/60 transition-colors"
                        >
                          {/* Name & Badge */}
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-full bg-orange-100 text-orange-700 font-bold text-xs flex items-center justify-center shrink-0 border border-orange-200">
                                {initial}
                              </div>
                              <div className="min-w-0">
                                <span className="font-semibold text-neutral-900 block truncate">
                                  {admin.full_name || 'Administrator'}
                                </span>
                                {isCurrentAdmin && (
                                  <span className="text-[10px] text-orange-600 font-medium">
                                    You (Current Session)
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Email */}
                          <td className="py-3.5 px-4 font-mono text-[11px] text-neutral-600">
                            {admin.email || '—'}
                          </td>

                          {/* Language */}
                          <td className="py-3.5 px-4 text-center">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-neutral-100 text-neutral-700 uppercase font-mono">
                              {admin.app_language || 'EN'}
                            </span>
                          </td>

                          {/* Status */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              {admin.status || 'Active'}
                            </span>
                          </td>

                          {/* Granted On */}
                          <td className="py-3.5 px-4 text-neutral-500 text-[11px] whitespace-nowrap">
                            {formatDate(admin.created_at)}
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            {isCurrentAdmin ? (
                              <span className="text-[11px] text-neutral-400 italic">
                                Protected
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setAdminToDemote(admin)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-neutral-600 hover:text-red-700 hover:bg-red-50 border border-neutral-200 rounded-lg transition-colors cursor-pointer"
                                title="Revoke administrator privileges"
                              >
                                <UserMinus className="w-3 h-3" />
                                <span>Demote</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>

              {!adminsLoading && filteredAdmins.length === 0 && (
                <div className="p-8 text-center text-xs text-neutral-500">
                  {adminSearch
                    ? 'No administrators matching search criteria.'
                    : 'No administrator records found.'}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal 1: Add New Admin (Select candidate from active users) */}
      {isAddAdminOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-neutral-200 shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-neutral-200/80 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center border border-orange-200">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-900">
                    Grant Administrator Privileges
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Select an active learner account to elevate to administrator
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsAddAdminOpen(false)}
                disabled={isPromoting}
                className="p-1 text-neutral-400 hover:text-neutral-700 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl text-xs text-amber-900">
                <span className="font-semibold block mb-0.5">Administrative Authority:</span>
                Administrators can create and delete content, broadcast push notifications, and modify platform settings. Only grant this to trusted personnel.
              </div>

              {/* Candidate Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={candidateSearch}
                  onChange={(e) => setCandidateSearch(e.target.value)}
                  placeholder="Search active users by name or email..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              {/* Candidate Selection List */}
              <div className="space-y-1.5 max-h-56 overflow-y-auto border border-neutral-200 rounded-xl p-2 bg-neutral-50/40">
                {candidatesLoading ? (
                  <div className="p-6 text-center text-xs text-neutral-400 flex items-center justify-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading eligible active users...</span>
                  </div>
                ) : filteredCandidates.length === 0 ? (
                  <div className="p-6 text-center text-xs text-neutral-400">
                    {candidateSearch
                      ? 'No active users found matching search.'
                      : 'No eligible candidate users found.'}
                  </div>
                ) : (
                  filteredCandidates.map((candidate) => {
                    const isSelected = selectedCandidate?.id === candidate.id;
                    const initial = (candidate.full_name || candidate.email || 'U')
                      .charAt(0)
                      .toUpperCase();

                    return (
                      <button
                        key={candidate.id}
                        type="button"
                        onClick={() => setSelectedCandidate(candidate)}
                        className={`w-full p-2.5 rounded-lg border text-left flex items-center justify-between transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-orange-50/90 border-orange-300 ring-1 ring-orange-500/20'
                            : 'bg-white border-neutral-200/80 hover:bg-neutral-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-full bg-neutral-100 text-neutral-700 font-bold text-xs flex items-center justify-center shrink-0">
                            {initial}
                          </div>
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-neutral-900 block truncate">
                              {candidate.full_name || 'Anonymous User'}
                            </span>
                            <span className="text-[10px] text-neutral-400 font-mono block truncate">
                              {candidate.email || 'No email attached'}
                            </span>
                          </div>
                        </div>

                        {isSelected && (
                          <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0 ml-2" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="px-6 py-3 bg-neutral-50/80 border-t border-neutral-200/80 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsAddAdminOpen(false)}
                disabled={isPromoting}
                className="px-4 py-2 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmPromote}
                disabled={!selectedCandidate || isPromoting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>
                  {isPromoting
                    ? 'Granting Role...'
                    : selectedCandidate
                    ? `Promote "${selectedCandidate.full_name || selectedCandidate.email}"`
                    : 'Select a User'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Confirm Admin Demotion */}
      {adminToDemote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full border border-neutral-200 shadow-xl overflow-hidden p-6 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>

              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  Revoke Administrator Access
                </h3>
                <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                  Are you sure you want to demote{' '}
                  <strong className="text-neutral-800">
                    {adminToDemote.full_name || adminToDemote.email}
                  </strong>{' '}
                  to a regular learner role?
                </p>
                <p className="text-[11px] text-amber-700 bg-amber-50 p-2.5 rounded-lg border border-amber-200 mt-2">
                  This user will immediately lose access to the Dharma Admin portal and content management capabilities.
                </p>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setAdminToDemote(null)}
                disabled={isDemoting}
                className="px-4 py-2 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDemote}
                disabled={isDemoting}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 active:bg-red-800 rounded-lg transition-colors shadow-xs cursor-pointer"
              >
                {isDemoting ? 'Revoking...' : 'Confirm Demotion'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;
