import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { DharmaDashboardStats } from '../types';
import {
  Users,
  Activity,
  BookOpen,
  CheckCircle2,
  FileText,
  Bookmark,
  Bell,
  Eye,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  TrendingUp,
  FolderTree,
  Layers,
  Sparkles,
  Shield,
  HelpCircle,
  Scroll,
  Sun,
  Flower2,
  Compass,
  BookMarked,
  CircleDot,
  Landmark,
  Clock,
} from 'lucide-react';

interface RecentProfile {
  id: string;
  full_name: string | null;
  email: string | null;
  app_language: string | null;
  role: string | null;
  status: string | null;
  created_at: string;
}

interface PopularContentItem {
  content_id: string;
  type: string;
  slug: string;
  title: string;
  short_intro?: string | null;
  reading_time?: number | null;
  category_name?: string | null;
  reads_count?: number | null;
  [key: string]: any;
}

export const Dashboard: React.FC = () => {
  const { profile, user } = useAuth();
  const adminName = profile?.full_name || user?.user_metadata?.full_name || 'Admin';

  // Stats state
  const [stats, setStats] = useState<DharmaDashboardStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  // Recent Signups state
  const [recentProfiles, setRecentProfiles] = useState<RecentProfile[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(true);
  const [profilesError, setProfilesError] = useState<string | null>(null);

  // Popular Content state
  const [popularContent, setPopularContent] = useState<PopularContentItem[]>([]);
  const [popularLoading, setPopularLoading] = useState(true);
  const [popularError, setPopularError] = useState<string | null>(null);

  // Global refreshing state
  const [isRefreshing, setIsRefreshing] = useState(false);

  // 1. Fetch Dashboard Stats from admin_dashboard_stats() RPC
  const fetchStats = useCallback(async () => {
    try {
      setStatsLoading(true);
      setStatsError(null);

      const { data, error } = await supabase.rpc('admin_dashboard_stats');

      if (error) {
        throw error;
      }

      // If RPC returns array or single json object
      const statsObj = Array.isArray(data) ? data[0] : data;
      setStats(statsObj || null);
    } catch (err: any) {
      console.error('Error fetching admin_dashboard_stats:', err);
      setStatsError(err.message || 'Failed to load platform statistics.');
    } finally {
      setStatsLoading(false);
    }
  }, []);

  // 2. Fetch Recent 10 Signups from profiles table
  const fetchRecentProfiles = useCallback(async () => {
    try {
      setProfilesLoading(true);
      setProfilesError(null);

      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, app_language, role, status, created_at')
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) {
        throw error;
      }

      setRecentProfiles((data as RecentProfile[]) || []);
    } catch (err: any) {
      console.error('Error fetching recent signups:', err);
      setProfilesError(err.message || 'Failed to load recent signups.');
    } finally {
      setProfilesLoading(false);
    }
  }, []);

  // 3. Fetch Top 5 Popular Content from get_popular_content() RPC
  const fetchPopularContent = useCallback(async () => {
    try {
      setPopularLoading(true);
      setPopularError(null);

      const { data, error } = await supabase.rpc('get_popular_content', {
        lang: 'en',
        limit_count: 5,
      });

      if (error) {
        throw error;
      }

      const rawItems: any[] = Array.isArray(data) ? data : [];

      if (rawItems.length > 0) {
        // Enrich with category name if available from content_items
        const contentIds = rawItems.map((item) => item.content_id).filter(Boolean);
        if (contentIds.length > 0) {
          const { data: catData } = await supabase
            .from('content_items')
            .select('id, categories:category_id (name_en, slug)')
            .in('id', contentIds);

          const catMap = new Map<string, string>();
          catData?.forEach((ci: any) => {
            if (ci.categories?.name_en || ci.categories?.slug) {
              catMap.set(ci.id, ci.categories.name_en || ci.categories.slug);
            }
          });

          const enriched = rawItems.map((item) => ({
            ...item,
            category_name: item.category || item.category_name || catMap.get(item.content_id) || null,
          }));

          setPopularContent(enriched);
        } else {
          setPopularContent(rawItems);
        }
      } else {
        setPopularContent([]);
      }
    } catch (err: any) {
      console.error('Error fetching popular content:', err);
      setPopularError(err.message || 'Failed to load popular content.');
    } finally {
      setPopularLoading(false);
    }
  }, []);

  // Load all dashboard components on mount
  const refreshAll = useCallback(async () => {
    setIsRefreshing(true);
    await Promise.all([fetchStats(), fetchRecentProfiles(), fetchPopularContent()]);
    setIsRefreshing(false);
  }, [fetchStats, fetchRecentProfiles, fetchPopularContent]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Helper for formatting date
  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  // Helper for rendering content type badges
  const renderContentTypeBadge = (type: string) => {
    switch (type.toLowerCase()) {
      case 'question':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-50 text-violet-800 border border-violet-200">
            <HelpCircle className="w-2.5 h-2.5 text-violet-600" />
            Question
          </span>
        );
      case 'shloka':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            <Scroll className="w-2.5 h-2.5 text-amber-600" />
            Shloka
          </span>
        );
      case 'story':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200">
            <BookOpen className="w-2.5 h-2.5 text-indigo-600" />
            Story
          </span>
        );
      case 'deity':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
            <Sparkles className="w-2.5 h-2.5 text-rose-600" />
            Deity
          </span>
        );
      case 'festival':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
            <Sun className="w-2.5 h-2.5 text-orange-600" />
            Festival
          </span>
        );
      case 'tradition':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <Flower2 className="w-2.5 h-2.5 text-emerald-600" />
            Tradition
          </span>
        );
      case 'philosophy':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 text-teal-800 border border-teal-200">
            <Compass className="w-2.5 h-2.5 text-teal-600" />
            Philosophy
          </span>
        );
      case 'scripture':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-800 border border-blue-200">
            <BookMarked className="w-2.5 h-2.5 text-blue-600" />
            Scripture
          </span>
        );
      case 'symbol':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-50 text-cyan-800 border border-cyan-200">
            <CircleDot className="w-2.5 h-2.5 text-cyan-600" />
            Symbol
          </span>
        );
      case 'temple':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-50 text-purple-800 border border-purple-200">
            <Landmark className="w-2.5 h-2.5 text-purple-600" />
            Temple
          </span>
        );
      case 'discovery':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-yellow-50 text-yellow-800 border border-yellow-200">
            <Sparkles className="w-2.5 h-2.5 text-yellow-600" />
            Discovery
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-neutral-100 text-neutral-800 border border-neutral-200 capitalize">
            {type}
          </span>
        );
    }
  };

  // Stat Cards Configuration
  const statCardsConfig = [
    {
      title: 'Total Users',
      value: stats?.total_users,
      icon: Users,
      color: 'text-indigo-600 bg-indigo-50 border-indigo-200',
      description: 'Registered learners across platform',
    },
    {
      title: 'Active Users',
      value: stats?.active_users,
      icon: Activity,
      color: 'text-emerald-600 bg-emerald-50 border-emerald-200',
      description: 'Engaged users with active status',
    },
    {
      title: 'Total Content',
      value: stats?.total_content,
      icon: BookOpen,
      color: 'text-orange-600 bg-orange-50 border-orange-200',
      description: 'Shlokas, stories, and sacred topics',
    },
    {
      title: 'Published Content',
      value: stats?.published_content,
      icon: CheckCircle2,
      color: 'text-teal-600 bg-teal-50 border-teal-200',
      description: 'Live & accessible to learners',
    },
    {
      title: 'Draft Content',
      value: stats?.draft_content,
      icon: FileText,
      color: 'text-amber-600 bg-amber-50 border-amber-200',
      description: 'Unpublished works in progress',
    },
    {
      title: 'Total Reads',
      value: stats?.total_reads,
      icon: Eye,
      color: 'text-blue-600 bg-blue-50 border-blue-200',
      description: 'Cumulative content reads recorded',
    },
    {
      title: 'Total Saves',
      value: stats?.total_saves,
      icon: Bookmark,
      color: 'text-rose-600 bg-rose-50 border-rose-200',
      description: 'Bookmarked verses & favorites',
    },
    {
      title: 'Notifications Sent',
      value: stats?.total_notifications_sent,
      icon: Bell,
      color: 'text-purple-600 bg-purple-50 border-purple-200',
      description: 'Platform broadcasts delivered',
    },
  ];

  return (
    <div className="space-y-8 pb-12">
      {/* Welcome Banner & Refresh Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-neutral-200/80">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
              Welcome, {adminName}
            </h1>
            <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-orange-100 text-orange-800 border border-orange-200">
              Admin Console
            </span>
          </div>
          <p className="text-xs text-neutral-500 mt-1">
            Real-time overview of users, content repository, engagement metrics, and daily curation.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2 text-xs text-neutral-500 bg-white px-3 py-1.5 rounded-lg border border-neutral-200/80 shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Supabase Connected</span>
          </div>

          <button
            type="button"
            onClick={refreshAll}
            disabled={isRefreshing}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-200/90 rounded-lg transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-neutral-600 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh Data'}</span>
          </button>
        </div>
      </div>

      {/* 1. Platform Metrics Grid (admin_dashboard_stats) */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-orange-600" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
              Platform Metrics (Live RPC)
            </h2>
          </div>
          <span className="text-[11px] text-neutral-400 font-mono">
            rpc: admin_dashboard_stats()
          </span>
        </div>

        {/* Stats Error State */}
        {statsError && (
          <div className="mb-4 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{statsError}</span>
            </div>
            <button
              onClick={fetchStats}
              className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
            >
              Retry Stats
            </button>
          </div>
        )}

        {/* Stats Cards Grid (8 Cards) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {statsLoading
            ? Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-white p-5 rounded-xl border border-neutral-200/80 shadow-2xs animate-pulse"
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="h-4 w-24 bg-neutral-200 rounded" />
                    <div className="h-8 w-8 bg-neutral-200 rounded-lg" />
                  </div>
                  <div className="h-8 w-16 bg-neutral-200 rounded mb-2" />
                  <div className="h-3 w-36 bg-neutral-100 rounded" />
                </div>
              ))
            : statCardsConfig.map((stat) => {
                const formattedVal =
                  typeof stat.value === 'number'
                    ? stat.value.toLocaleString()
                    : stat.value !== undefined && stat.value !== null
                    ? String(stat.value)
                    : '0';

                return (
                  <div
                    key={stat.title}
                    className="bg-white p-5 rounded-xl border border-neutral-200/80 shadow-2xs hover:border-neutral-300 transition-all flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-neutral-600">
                          {stat.title}
                        </span>
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center border ${stat.color}`}
                        >
                          <stat.icon className="w-4 h-4" />
                        </div>
                      </div>

                      <div className="mt-3 flex items-baseline gap-2">
                        <span className="text-2xl font-bold tracking-tight text-neutral-900">
                          {formattedVal}
                        </span>
                      </div>
                    </div>

                    <p className="text-[11px] text-neutral-400 mt-3 truncate">
                      {stat.description}
                    </p>
                  </div>
                );
              })}
        </div>
      </div>

      {/* 2 & 3. Split Grid: Recent Signups (Left) & Top Popular Content (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Recent Signups (2 Columns wide) */}
        <div className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-orange-600" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                Recent Signups (Last 10)
              </h2>
            </div>
            <Link
              to="/users"
              className="text-xs font-semibold text-orange-600 hover:text-orange-700 flex items-center gap-1 cursor-pointer"
            >
              <span>View All Users</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden">
            {/* Error Banner */}
            {profilesError && (
              <div className="p-4 bg-red-50 border-b border-red-200 text-red-800 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{profilesError}</span>
                </div>
                <button
                  onClick={fetchRecentProfiles}
                  className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-neutral-50/80 border-b border-neutral-200/80 text-neutral-500 font-semibold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Language</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Joined</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-neutral-100">
                  {/* Loading Skeletons */}
                  {profilesLoading &&
                    Array.from({ length: 6 }).map((_, i) => (
                      <tr key={i} className="animate-pulse">
                        <td className="py-3 px-4">
                          <div className="h-4 w-32 bg-neutral-200 rounded mb-1" />
                          <div className="h-3 w-40 bg-neutral-100 rounded" />
                        </td>
                        <td className="py-3 px-4">
                          <div className="h-4 w-8 bg-neutral-200 rounded" />
                        </td>
                        <td className="py-3 px-4">
                          <div className="h-4 w-12 bg-neutral-200 rounded" />
                        </td>
                        <td className="py-3 px-4">
                          <div className="h-4 w-14 bg-neutral-200 rounded" />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="h-4 w-20 bg-neutral-200 rounded ml-auto" />
                        </td>
                      </tr>
                    ))}

                  {/* Rows */}
                  {!profilesLoading && recentProfiles.length > 0 &&
                    recentProfiles.map((p) => {
                      const initial = (p.full_name || p.email || 'U').charAt(0).toUpperCase();
                      const langCode = p.app_language ? p.app_language.toUpperCase() : 'EN';
                      const isActive = p.status?.toLowerCase() === 'active';

                      return (
                        <tr
                          key={p.id}
                          className="hover:bg-neutral-50/60 transition-colors"
                        >
                          {/* User Name & Email */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-full bg-orange-100 text-orange-700 font-bold text-xs flex items-center justify-center shrink-0 border border-orange-200">
                                {initial}
                              </div>
                              <div className="min-w-0">
                                <span className="font-semibold text-neutral-900 block truncate">
                                  {p.full_name || 'Anonymous Learner'}
                                </span>
                                <span className="text-[11px] text-neutral-400 block truncate">
                                  {p.email || 'No email registered'}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* App Language */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-neutral-100 text-neutral-700 border border-neutral-200 font-mono">
                              {langCode}
                            </span>
                          </td>

                          {/* Role */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            {p.role === 'admin' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <Shield className="w-2.5 h-2.5 text-emerald-600" />
                                Admin
                              </span>
                            ) : (
                              <span className="text-neutral-600 font-medium">User</span>
                            )}
                          </td>

                          {/* Status */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            {isActive ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500">
                                <span className="w-1.5 h-1.5 rounded-full bg-neutral-300" />
                                {p.status || 'Inactive'}
                              </span>
                            )}
                          </td>

                          {/* Joined At */}
                          <td className="py-3 px-4 text-right text-neutral-500 text-[11px] whitespace-nowrap">
                            {formatDate(p.created_at)}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            {/* Empty State */}
            {!profilesLoading && recentProfiles.length === 0 && (
              <div className="p-8 text-center">
                <Users className="w-8 h-8 text-neutral-300 mx-auto mb-2" />
                <p className="text-xs font-semibold text-neutral-700">No user signups yet</p>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Registered learners will automatically appear here once authenticated.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Top 5 Popular Content (get_popular_content) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-orange-600" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                Top 5 Popular Content
              </h2>
            </div>
            <Link
              to="/content"
              className="text-xs font-semibold text-orange-600 hover:text-orange-700 flex items-center gap-1 cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden divide-y divide-neutral-100">
            {/* Error Banner */}
            {popularError && (
              <div className="p-3 bg-red-50 border-b border-red-200 text-red-800 text-xs flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{popularError}</span>
                </div>
                <button
                  onClick={fetchPopularContent}
                  className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Loading Skeletons */}
            {popularLoading &&
              Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="p-4 animate-pulse flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-neutral-200 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="h-4 w-3/4 bg-neutral-200 rounded mb-1.5" />
                    <div className="h-3 w-1/2 bg-neutral-100 rounded" />
                  </div>
                </div>
              ))}

            {/* Popular Items */}
            {!popularLoading && popularContent.length > 0 &&
              popularContent.map((item, idx) => {
                return (
                  <div
                    key={item.content_id || idx}
                    className="p-4 hover:bg-neutral-50/60 transition-colors flex items-start gap-3 group"
                  >
                    {/* Rank Badge */}
                    <span
                      className={`w-6 h-6 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${
                        idx === 0
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : idx === 1
                          ? 'bg-neutral-200 text-neutral-800'
                          : idx === 2
                          ? 'bg-orange-100 text-orange-800'
                          : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {idx + 1}
                    </span>

                    {/* Content Details */}
                    <div className="flex-1 min-w-0">
                      <Link
                        to={`/content/${item.content_id}/edit`}
                        className="text-xs font-semibold text-neutral-900 group-hover:text-orange-600 transition-colors line-clamp-1 block leading-tight"
                      >
                        {item.title || item.slug || 'Untitled Content'}
                      </Link>

                      {item.short_intro && (
                        <p className="text-[11px] text-neutral-500 line-clamp-1 mt-0.5">
                          {item.short_intro}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {item.type && renderContentTypeBadge(item.type)}

                        {item.category_name && (
                          <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-neutral-100 text-neutral-600 border border-neutral-200">
                            {item.category_name}
                          </span>
                        )}

                        {typeof item.reading_time === 'number' && item.reading_time > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-neutral-400">
                            <Clock className="w-2.5 h-2.5" />
                            <span>{item.reading_time}m</span>
                          </span>
                        )}

                        {typeof item.reads_count === 'number' && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-blue-600 font-semibold ml-auto">
                            <Eye className="w-2.5 h-2.5" />
                            <span>{item.reads_count.toLocaleString()} reads</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

            {/* Empty State */}
            {!popularLoading && popularContent.length === 0 && (
              <div className="p-8 text-center">
                <BookOpen className="w-8 h-8 text-neutral-300 mx-auto mb-2" />
                <p className="text-xs font-semibold text-neutral-700">No popular content data</p>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Popular articles and shlokas will be ranked here as learners interact.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. Core Admin Navigation Shortcuts */}
      <div>
        <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-700 mb-3">
          Quick Access Modules
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            to="/content"
            className="group bg-white p-4 rounded-xl border border-neutral-200/80 hover:border-orange-300 hover:shadow-xs transition-all flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0 border border-orange-200/60">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-neutral-900 group-hover:text-orange-700 transition-colors">
                  Content Library
                </h3>
                <p className="text-[11px] text-neutral-400">Shlokas, stories & verses</p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-neutral-300 group-hover:text-orange-600 group-hover:translate-x-0.5 transition-all" />
          </Link>

          <Link
            to="/categories"
            className="group bg-white p-4 rounded-xl border border-neutral-200/80 hover:border-orange-300 hover:shadow-xs transition-all flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0 border border-orange-200/60">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-neutral-900 group-hover:text-orange-700 transition-colors">
                  Categories
                </h3>
                <p className="text-[11px] text-neutral-400">Primary knowledge domains</p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-neutral-300 group-hover:text-orange-600 group-hover:translate-x-0.5 transition-all" />
          </Link>

          <Link
            to="/subtopics"
            className="group bg-white p-4 rounded-xl border border-neutral-200/80 hover:border-orange-300 hover:shadow-xs transition-all flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0 border border-orange-200/60">
                <FolderTree className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-neutral-900 group-hover:text-orange-700 transition-colors">
                  Subtopics
                </h3>
                <p className="text-[11px] text-neutral-400">Hierarchical learning paths</p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-neutral-300 group-hover:text-orange-600 group-hover:translate-x-0.5 transition-all" />
          </Link>

          <Link
            to="/featured"
            className="group bg-white p-4 rounded-xl border border-neutral-200/80 hover:border-orange-300 hover:shadow-xs transition-all flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0 border border-orange-200/60">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-neutral-900 group-hover:text-orange-700 transition-colors">
                  Daily Discovery
                </h3>
                <p className="text-[11px] text-neutral-400">Daily featured content</p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-neutral-300 group-hover:text-orange-600 group-hover:translate-x-0.5 transition-all" />
          </Link>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
