import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Bell,
  Plus,
  Search,
  RefreshCw,
  Edit,
  Send,
  AlertCircle,
  CheckCircle2,
  PauseCircle,
  StopCircle,
  Calendar,
  Clock,
  Users,
  User,
  Sparkles,
  Layers,
  ArrowRight,
  Flame,
  HelpCircle,
  Scroll,
  Sun,
  Info,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  NotificationItem,
  NotificationType,
  ScheduleType,
  NotificationStatus,
  NotificationTargetLanguage,
} from '../types';
import toast from 'react-hot-toast';
import { NotificationModal } from '../components/NotificationModal';

export const Notifications: React.FC = () => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | NotificationType>('all');
  const [selectedSchedule, setSelectedSchedule] = useState<'all' | ScheduleType>('all');
  const [selectedStatus, setSelectedStatus] = useState<'all' | NotificationStatus>('all');
  const [selectedTargetLang, setSelectedTargetLang] = useState<'all' | NotificationTargetLanguage>('all');

  // Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [itemToEdit, setItemToEdit] = useState<NotificationItem | null>(null);
  const [confirmSendItem, setConfirmSendItem] = useState<NotificationItem | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  // Fetch notifications with translations and linked user/content profiles
  const fetchNotifications = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      let query = supabase
        .from('notifications')
        .select(`
          id,
          type,
          content_id,
          schedule_type,
          schedule_days,
          schedule_time,
          start_date,
          end_date,
          target_language,
          target_user_id,
          status,
          created_at,
          updated_at,
          notification_translations (
            id,
            notification_id,
            language,
            title,
            body
          ),
          profiles:target_user_id (
            id,
            full_name,
            email
          ),
          content_items:content_id (
            id,
            type,
            slug
          )
        `)
        .order('created_at', { ascending: false });

      if (selectedType !== 'all') {
        query = query.eq('type', selectedType);
      }
      if (selectedSchedule !== 'all') {
        query = query.eq('schedule_type', selectedSchedule);
      }
      if (selectedStatus !== 'all') {
        query = query.eq('status', selectedStatus);
      }
      if (selectedTargetLang !== 'all') {
        query = query.eq('target_language', selectedTargetLang);
      }

      const { data, error: notifError } = await query;

      if (notifError) throw notifError;

      setNotifications((data as any as NotificationItem[]) || []);
    } catch (err: any) {
      console.error('Error fetching notifications:', err);
      setError(err.message || 'Failed to load notifications from Supabase.');
    } finally {
      setLoading(false);
    }
  }, [selectedType, selectedSchedule, selectedStatus, selectedTargetLang]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Helper to extract title: prefer 'en', fallback to any available
  const getResolvedTitle = (item: NotificationItem): string => {
    const translations = item.notification_translations || [];
    const enTr = translations.find((t) => t.language.toLowerCase() === 'en');
    if (enTr && enTr.title.trim()) return enTr.title;

    const anyTr = translations.find((t) => t.title && t.title.trim());
    if (anyTr && anyTr.title.trim()) return anyTr.title;

    return `Notification #${item.id.slice(0, 8)}`;
  };

  // Helper to extract message preview
  const getResolvedBody = (item: NotificationItem): string => {
    const translations = item.notification_translations || [];
    const enTr = translations.find((t) => t.language.toLowerCase() === 'en');
    if (enTr && enTr.body.trim()) return enTr.body;

    const anyTr = translations.find((t) => t.body && t.body.trim());
    if (anyTr && anyTr.body.trim()) return anyTr.body;

    return '';
  };

  // Filter items client-side by search
  const filteredNotifications = useMemo(() => {
    return notifications.filter((item) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const title = getResolvedTitle(item).toLowerCase();
      const body = getResolvedBody(item).toLowerCase();
      const typeStr = item.type.toLowerCase();
      const user = item.profiles?.full_name?.toLowerCase() || '';
      const email = item.profiles?.email?.toLowerCase() || '';

      return (
        title.includes(q) ||
        body.includes(q) ||
        typeStr.includes(q) ||
        user.includes(q) ||
        email.includes(q)
      );
    });
  }, [notifications, searchQuery]);

  // Render Type Badge
  const renderTypeBadge = (t: NotificationType) => {
    switch (t) {
      case 'daily_wisdom':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-200">
            <Sparkles className="w-3 h-3 text-amber-600" />
            <span>Daily Wisdom</span>
          </span>
        );
      case 'new_content':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200">
            <Scroll className="w-3 h-3 text-indigo-600" />
            <span>New Content</span>
          </span>
        );
      case 'festival':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
            <Sun className="w-3 h-3 text-orange-600" />
            <span>Festival</span>
          </span>
        );
      case 'update':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-800 border border-sky-200">
            <Info className="w-3 h-3 text-sky-600" />
            <span>Update</span>
          </span>
        );
      case 'custom':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-800 border border-purple-200">
            <Bell className="w-3 h-3 text-purple-600" />
            <span>Custom</span>
          </span>
        );
    }
  };

  // Render Schedule Type Badge
  const renderScheduleBadge = (sched: ScheduleType, days?: number[] | null) => {
    const dayNames = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
    switch (sched) {
      case 'once':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-neutral-100 text-neutral-700 border border-neutral-200">
            One-time
          </span>
        );
      case 'daily':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            Daily
          </span>
        );
      case 'weekly':
        const daysLabel = days && days.length > 0 ? days.map((d) => dayNames[d]).join(', ') : 'Weekly';
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 text-blue-800 border border-blue-200" title={`Days: ${daysLabel}`}>
            Weekly ({days?.length ?? 0}d)
          </span>
        );
    }
  };

  // Render Target Badge
  const renderTargetBadge = (item: NotificationItem) => {
    if (item.target_user_id) {
      const uName = item.profiles?.full_name || item.profiles?.email || 'Single User';
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-800 border border-neutral-200" title={item.profiles?.email || ''}>
          <User className="w-2.5 h-2.5 text-neutral-500" />
          <span className="max-w-[120px] truncate">{uName}</span>
        </span>
      );
    }

    switch (item.target_language) {
      case 'en':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-blue-50 text-blue-800 border border-blue-200 font-mono">
            EN Learners
          </span>
        );
      case 'hi':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-orange-50 text-orange-800 border border-orange-200 font-sans">
            HI (हिन्दी)
          </span>
        );
      case 'mr':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 font-sans">
            MR (मराठी)
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-800 border border-neutral-200">
            <Users className="w-2.5 h-2.5 text-neutral-500" />
            <span>All Users</span>
          </span>
        );
    }
  };

  // Render Status Badge
  const renderStatusBadge = (st: NotificationStatus) => {
    switch (st) {
      case 'active':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            <span>Active</span>
          </span>
        );
      case 'paused':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            <PauseCircle className="w-3 h-3 text-amber-600" />
            <span>Paused</span>
          </span>
        );
      case 'stopped':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-100 text-neutral-600 border border-neutral-200">
            <StopCircle className="w-3 h-3 text-neutral-400" />
            <span>Stopped</span>
          </span>
        );
    }
  };

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return <span className="text-neutral-300">—</span>;
    try {
      const d = new Date(dateStr);
      return (
        <span className="text-[11px] text-neutral-600 font-mono">
          {d.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}
        </span>
      );
    } catch {
      return dateStr;
    }
  };

  const handleOpenAdd = () => {
    setItemToEdit(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: NotificationItem) => {
    setItemToEdit(item);
    setIsModalOpen(true);
  };

  // Dispatch push notification immediately via send-push Edge Function with DB fallback
  const handleConfirmSend = async () => {
    if (!confirmSendItem) return;

    try {
      setIsSending(true);
      setSendingId(confirmSendItem.id);

      let edgeFunctionSucceeded = false;

      try {
        const { data, error: sendErr } = await supabase.functions.invoke('send-push', {
          body: { notification_id: confirmSendItem.id },
        });

        if (!sendErr) {
          edgeFunctionSucceeded = true;
          toast.success('Push notification dispatched successfully!');
        } else {
          console.warn('send-push Edge Function returned error:', sendErr);
        }
      } catch (invokeErr: any) {
        console.warn('send-push invoke exception:', invokeErr);
      }

      // If Edge Function was unreachable, ensure notification status is active in DB
      if (!edgeFunctionSucceeded) {
        const { error: updateErr } = await supabase
          .from('notifications')
          .update({
            status: 'active',
            updated_at: new Date().toISOString(),
          })
          .eq('id', confirmSendItem.id);

        if (updateErr) {
          throw updateErr;
        }

        toast.success('Notification marked active and scheduled for delivery.');
      }

      setConfirmSendItem(null);
      fetchNotifications();
    } catch (err: any) {
      console.error('Failed to dispatch push notification:', err);
      toast.error(err.message || 'Failed to dispatch push notification.');
    } finally {
      setIsSending(false);
      setSendingId(null);
    }
  };


  // Summary Metrics
  const metrics = useMemo(() => {
    const total = notifications.length;
    let active = 0;
    let daily = 0;
    let weekly = 0;
    let once = 0;

    notifications.forEach((n) => {
      if (n.status === 'active') active++;
      if (n.schedule_type === 'daily') daily++;
      if (n.schedule_type === 'weekly') weekly++;
      if (n.schedule_type === 'once') once++;
    });

    return { total, active, daily, weekly, once };
  }, [notifications]);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-neutral-200/80">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
              Engagement Engine
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-900">
            Platform Notifications
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Schedule daily wisdom, festival alerts, new shlokas, and personalized notifications.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={fetchNotifications}
            disabled={loading}
            className="p-2 text-neutral-600 hover:text-neutral-900 bg-white hover:bg-neutral-50 border border-neutral-200/90 rounded-lg transition-colors cursor-pointer"
            title="Refresh list"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create Notification</span>
          </button>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-neutral-500 font-medium block">Total Notifications</span>
          <span className="text-lg font-bold text-neutral-900 mt-0.5 block">{metrics.total}</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-emerald-700 font-medium block">Active Schedules</span>
          <span className="text-lg font-bold text-emerald-800 mt-0.5 block">{metrics.active}</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-blue-700 font-medium block">Daily Recurring</span>
          <span className="text-lg font-bold text-blue-900 mt-0.5 block">{metrics.daily}</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
          <span className="text-[11px] text-purple-700 font-medium block">Weekly / One-Time</span>
          <span className="text-lg font-bold text-purple-900 mt-0.5 block">
            {metrics.weekly + metrics.once}
          </span>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs flex flex-col lg:flex-row gap-3 items-center justify-between">
        {/* Search Input */}
        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, body, or recipient..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 hover:bg-neutral-100/50 focus:bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
          />
        </div>

        {/* Filters Group */}
        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          {/* Type Filter */}
          <div className="flex items-center gap-1">
            <span className="text-xs text-neutral-400 font-medium">Type:</span>
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
            >
              <option value="all">All Types (5)</option>
              <option value="daily_wisdom">Daily Wisdom</option>
              <option value="new_content">New Content</option>
              <option value="festival">Festival</option>
              <option value="update">Update</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          {/* Schedule Filter */}
          <div className="flex items-center gap-1">
            <span className="text-xs text-neutral-400 font-medium">Schedule:</span>
            <select
              value={selectedSchedule}
              onChange={(e) => setSelectedSchedule(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
            >
              <option value="all">All Schedules</option>
              <option value="once">Once</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1">
            <span className="text-xs text-neutral-400 font-medium">Status:</span>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="stopped">Stopped</option>
            </select>
          </div>

          {/* Target Language Filter */}
          <div className="flex items-center gap-1">
            <span className="text-xs text-neutral-400 font-medium">Target:</span>
            <select
              value={selectedTargetLang}
              onChange={(e) => setSelectedTargetLang(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2 py-1.5 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
            >
              <option value="all">All Audiences</option>
              <option value="en">English Only</option>
              <option value="hi">Hindi Only</option>
              <option value="mr">Marathi Only</option>
            </select>
          </div>

          {/* Reset Filters */}
          {(searchQuery ||
            selectedType !== 'all' ||
            selectedSchedule !== 'all' ||
            selectedStatus !== 'all' ||
            selectedTargetLang !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedType('all');
                setSelectedSchedule('all');
                setSelectedStatus('all');
                setSelectedTargetLang('all');
              }}
              className="text-xs text-orange-600 hover:text-orange-700 font-medium px-2 py-1 rounded cursor-pointer"
            >
              Reset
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
            onClick={fetchNotifications}
            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Notifications Table */}
      <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-neutral-50/80 border-b border-neutral-200/80 text-neutral-500 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3.5 px-4">Type</th>
                <th className="py-3.5 px-4">Title & Copy</th>
                <th className="py-3.5 px-4">Schedule</th>
                <th className="py-3.5 px-4">Target Audience</th>
                <th className="py-3.5 px-4 text-center">Time (24h)</th>
                <th className="py-3.5 px-4">Start Date</th>
                <th className="py-3.5 px-4">End Date</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-neutral-100">
              {/* Loading Skeletons */}
              {loading &&
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-4 px-4">
                      <div className="h-5 w-24 bg-neutral-200 rounded-full" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-44 bg-neutral-200 rounded mb-1" />
                      <div className="h-3 w-56 bg-neutral-100 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-16 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-20 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4 text-center">
                      <div className="h-4 w-12 bg-neutral-200 rounded mx-auto" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-20 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-4 w-20 bg-neutral-200 rounded" />
                    </td>
                    <td className="py-4 px-4 text-center">
                      <div className="h-5 w-16 bg-neutral-200 rounded-full mx-auto" />
                    </td>
                    <td className="py-4 px-4 text-right">
                      <div className="h-6 w-20 bg-neutral-200 rounded ml-auto" />
                    </td>
                  </tr>
                ))}

              {/* Data Rows */}
              {!loading && filteredNotifications.length > 0 &&
                filteredNotifications.map((item) => {
                  const title = getResolvedTitle(item);
                  const body = getResolvedBody(item);

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-neutral-50/60 transition-colors group"
                    >
                      {/* Type Badge */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {renderTypeBadge(item.type)}
                      </td>

                      {/* Title & Body Preview */}
                      <td className="py-4 px-4 max-w-xs">
                        <span className="font-semibold text-neutral-900 block truncate leading-tight">
                          {title}
                        </span>
                        {body && (
                          <span className="text-[11px] text-neutral-400 block truncate mt-0.5">
                            {body}
                          </span>
                        )}
                        {item.content_items && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-orange-600 font-mono mt-1">
                            Linked: /{item.content_items.slug}
                          </span>
                        )}
                      </td>

                      {/* Schedule Badge */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {renderScheduleBadge(item.schedule_type, item.schedule_days)}
                      </td>

                      {/* Target Audience */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {renderTargetBadge(item)}
                      </td>

                      {/* Schedule Time */}
                      <td className="py-4 px-4 text-center font-mono text-neutral-700 whitespace-nowrap">
                        {item.schedule_time ? item.schedule_time.slice(0, 5) : '—'}
                      </td>

                      {/* Start Date */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {formatDate(item.start_date)}
                      </td>

                      {/* End Date */}
                      <td className="py-4 px-4 whitespace-nowrap">
                        {formatDate(item.end_date)}
                      </td>

                      {/* Status */}
                      <td className="py-4 px-4 text-center whitespace-nowrap">
                        {renderStatusBadge(item.status)}
                      </td>

                      {/* Actions: Edit & Send Now (Disabled) */}
                      <td className="py-4 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          {/* Send Now Button (Active via send-push Edge Function) */}
                          <button
                            type="button"
                            onClick={() => setConfirmSendItem(item)}
                            disabled={isSending && sendingId === item.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100/90 border border-orange-200/90 rounded-lg transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
                            title="Send push broadcast immediately"
                          >
                            {isSending && sendingId === item.id ? (
                              <RefreshCw className="w-3 h-3 animate-spin text-orange-600" />
                            ) : (
                              <Send className="w-3 h-3 text-orange-600" />
                            )}
                            <span>{isSending && sendingId === item.id ? 'Sending...' : 'Send Now'}</span>
                          </button>

                          {/* Edit Button */}
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            className="p-1.5 text-neutral-500 hover:text-orange-600 hover:bg-orange-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Notification"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {!loading && filteredNotifications.length === 0 && (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto mb-3 border border-orange-200/80">
              <Bell className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-neutral-900">
              {searchQuery ||
              selectedType !== 'all' ||
              selectedSchedule !== 'all' ||
              selectedStatus !== 'all' ||
              selectedTargetLang !== 'all'
                ? 'No matching notifications found'
                : 'No notification schedules configured'}
            </h3>
            <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
              {searchQuery ||
              selectedType !== 'all' ||
              selectedSchedule !== 'all' ||
              selectedStatus !== 'all' ||
              selectedTargetLang !== 'all'
                ? 'Try adjusting your search criteria or filters.'
                : 'Create scheduled push broadcasts, daily verses, or festival announcements for learners.'}
            </p>
            <div className="mt-4">
              <button
                type="button"
                onClick={handleOpenAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Notification</span>
              </button>
            </div>
          </div>
        )}

        {/* Table Footer Summary */}
        {!loading && notifications.length > 0 && (
          <div className="px-4 py-3 bg-neutral-50/80 border-t border-neutral-200/80 flex items-center justify-between text-xs text-neutral-500">
            <div>
              Total Notifications:{' '}
              <span className="font-semibold text-neutral-900">{notifications.length}</span>
              {filteredNotifications.length !== notifications.length && (
                <span className="ml-1 text-neutral-400">
                  ({filteredNotifications.length} matching filters)
                </span>
              )}
            </div>

            <div className="text-[11px] text-neutral-400">
              Active: <span className="text-emerald-700 font-semibold">{metrics.active}</span> | 
              Templates: Permanent (Delete protected)
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Notification Modal */}
      <NotificationModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchNotifications}
        itemToEdit={itemToEdit}
      />

      {/* Confirmation Dialog for Immediate Push Dispatch (send-push Edge Function) */}
      {confirmSendItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-neutral-200 shadow-xl overflow-hidden p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 border border-orange-200 flex items-center justify-center shrink-0">
                  <Send className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-900">
                    Dispatch Push Notification Now
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Trigger an immediate broadcast via <code className="font-mono bg-neutral-100 text-neutral-700 px-1 py-0.5 rounded text-[10px]">send-push</code> Edge Function
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setConfirmSendItem(null)}
                disabled={isSending}
                className="p-1 text-neutral-400 hover:text-neutral-700 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Notification Preview Card */}
            <div className="p-4 bg-neutral-50/80 rounded-xl border border-neutral-200/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {renderTypeBadge(confirmSendItem.type)}
                  {renderScheduleBadge(confirmSendItem.schedule_type, confirmSendItem.schedule_days)}
                </div>
                {renderTargetBadge(confirmSendItem)}
              </div>

              <div>
                <span className="text-[11px] font-semibold text-neutral-400 block uppercase tracking-wider">
                  Notification Title
                </span>
                <span className="text-xs font-bold text-neutral-900 block mt-0.5">
                  {getResolvedTitle(confirmSendItem)}
                </span>
              </div>

              {getResolvedBody(confirmSendItem) && (
                <div>
                  <span className="text-[11px] font-semibold text-neutral-400 block uppercase tracking-wider">
                    Message Body
                  </span>
                  <p className="text-xs text-neutral-700 mt-0.5 leading-relaxed bg-white p-2.5 rounded-lg border border-neutral-200/60 font-sans">
                    {getResolvedBody(confirmSendItem)}
                  </p>
                </div>
              )}
            </div>

            {/* Broadcast Warning Notice */}
            <div className="p-3 bg-amber-50/80 border border-amber-200/90 rounded-xl text-xs text-amber-900 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-[11px] leading-relaxed">
                <span className="font-semibold block text-amber-900">Immediate Audience Delivery:</span>
                This will trigger push notifications immediately to registered learner devices matching the audience criteria.
              </div>
            </div>

            {/* Modal Actions */}
            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmSendItem(null)}
                disabled={isSending}
                className="px-4 py-2 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSend}
                disabled={isSending}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-50"
              >
                {isSending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Dispatching Broadcast...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Push Broadcast</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

  );
};

export default Notifications;
