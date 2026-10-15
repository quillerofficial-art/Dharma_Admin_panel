import React, { useState, useEffect } from 'react';
import {
  X,
  Bell,
  Save,
  AlertCircle,
  Search,
  Check,
  Calendar,
  Clock,
  User,
  Users,
  Layers,
  Sparkles,
  HelpCircle,
  Scroll,
  BookOpen,
  Sun,
  Flame,
  Info,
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

interface AvailableContent {
  id: string;
  type: string;
  slug: string;
  title: string;
}

interface AvailableProfile {
  id: string;
  full_name: string | null;
  email: string | null;
  app_language: string | null;
}

interface NotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  itemToEdit?: NotificationItem | null;
}

const WEEKDAYS = [
  { label: 'Sun', value: 0 },
  { label: 'Mon', value: 1 },
  { label: 'Tue', value: 2 },
  { label: 'Wed', value: 3 },
  { label: 'Thu', value: 4 },
  { label: 'Fri', value: 5 },
  { label: 'Sat', value: 6 },
];

export const NotificationModal: React.FC<NotificationModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  itemToEdit,
}) => {
  const isEdit = !!itemToEdit;

  // Basic Info
  const [type, setType] = useState<NotificationType>('daily_wisdom');
  const [contentId, setContentId] = useState<string>('');
  const [scheduleType, setScheduleType] = useState<ScheduleType>('daily');
  const [status, setStatus] = useState<NotificationStatus>('active');

  // Schedule Info
  const [scheduleDays, setScheduleDays] = useState<number[]>([1, 2, 3, 4, 5]); // Mon-Fri default for weekly
  const [scheduleTime, setScheduleTime] = useState<string>('08:00');
  const [startDate, setStartDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [endDate, setEndDate] = useState<string>('');

  // Target Info
  const [targetMode, setTargetMode] = useState<'all' | 'en' | 'hi' | 'mr' | 'single'>('all');
  const [targetUserId, setTargetUserId] = useState<string>('');

  // Translation Tabs
  const [activeLangTab, setActiveLangTab] = useState<'en' | 'hi' | 'mr'>('en');
  const [translations, setTranslations] = useState<{
    en: { title: string; body: string };
    hi: { title: string; body: string };
    mr: { title: string; body: string };
  }>({
    en: { title: '', body: '' },
    hi: { title: '', body: '' },
    mr: { title: '', body: '' },
  });

  // Pickers state
  const [availableContents, setAvailableContents] = useState<AvailableContent[]>([]);
  const [contentSearch, setContentSearch] = useState('');
  const [isContentPickerOpen, setIsContentPickerOpen] = useState(false);

  const [availableProfiles, setAvailableProfiles] = useState<AvailableProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [isUserPickerOpen, setIsUserPickerOpen] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Load Content items for optional linking
  useEffect(() => {
    if (!isOpen) return;

    const fetchContent = async () => {
      try {
        const { data, error } = await supabase
          .from('content_items')
          .select(`
            id,
            type,
            slug,
            content_translations (
              language,
              title
            )
          `)
          .order('created_at', { ascending: false })
          .limit(100);

        if (!error && data) {
          const formatted = data.map((c: any) => {
            const tr = c.content_translations || [];
            const enTr = tr.find((t: any) => t.language === 'en');
            const anyTr = tr[0];
            return {
              id: c.id,
              type: c.type,
              slug: c.slug,
              title: enTr?.title || anyTr?.title || c.slug,
            };
          });
          setAvailableContents(formatted);
        }
      } catch (err) {
        console.warn('Error fetching content for notification selector:', err);
      }
    };

    const fetchProfiles = async () => {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, email, app_language')
          .order('created_at', { ascending: false })
          .limit(100);

        if (!error && data) {
          setAvailableProfiles(data as AvailableProfile[]);
        }
      } catch (err) {
        console.warn('Error fetching profiles for notification selector:', err);
      }
    };

    fetchContent();
    fetchProfiles();
  }, [isOpen]);

  // Pre-fill on Edit or Reset on Add
  useEffect(() => {
    if (itemToEdit) {
      setType(itemToEdit.type || 'daily_wisdom');
      setContentId(itemToEdit.content_id || '');
      setScheduleType(itemToEdit.schedule_type || 'daily');
      setStatus(itemToEdit.status || 'active');

      setScheduleDays(itemToEdit.schedule_days || [1, 2, 3, 4, 5]);
      setScheduleTime(
        itemToEdit.schedule_time ? itemToEdit.schedule_time.slice(0, 5) : '08:00'
      );
      setStartDate(itemToEdit.start_date || new Date().toISOString().split('T')[0]);
      setEndDate(itemToEdit.end_date || '');

      if (itemToEdit.target_user_id) {
        setTargetMode('single');
        setTargetUserId(itemToEdit.target_user_id);
      } else {
        setTargetMode(itemToEdit.target_language || 'all');
        setTargetUserId('');
      }

      // Pre-fill translations
      const transState = {
        en: { title: '', body: '' },
        hi: { title: '', body: '' },
        mr: { title: '', body: '' },
      };

      if (itemToEdit.notification_translations) {
        itemToEdit.notification_translations.forEach((tr) => {
          if (tr.language === 'en' || tr.language === 'hi' || tr.language === 'mr') {
            transState[tr.language] = {
              title: tr.title || '',
              body: tr.body || '',
            };
          }
        });
      }
      setTranslations(transState);
      setErrorMessage(null);
    } else {
      setType('daily_wisdom');
      setContentId('');
      setScheduleType('daily');
      setStatus('active');
      setScheduleDays([1, 2, 3, 4, 5]);
      setScheduleTime('08:00');
      setStartDate(new Date().toISOString().split('T')[0]);
      setEndDate('');
      setTargetMode('all');
      setTargetUserId('');
      setTranslations({
        en: { title: '', body: '' },
        hi: { title: '', body: '' },
        mr: { title: '', body: '' },
      });
      setErrorMessage(null);
    }
    setIsContentPickerOpen(false);
    setIsUserPickerOpen(false);
  }, [itemToEdit, isOpen]);

  // Selected content & user details
  const selectedContent = availableContents.find((c) => c.id === contentId);
  const selectedUser = availableProfiles.find((u) => u.id === targetUserId);

  const toggleDay = (day: number) => {
    if (scheduleDays.includes(day)) {
      if (scheduleDays.length === 1) {
        toast.error('Weekly schedule must have at least one day selected');
        return;
      }
      setScheduleDays(scheduleDays.filter((d) => d !== day));
    } else {
      setScheduleDays([...scheduleDays, day].sort());
    }
  };

  const handleTranslationChange = (
    lang: 'en' | 'hi' | 'mr',
    field: 'title' | 'body',
    val: string
  ) => {
    setTranslations((prev) => ({
      ...prev,
      [lang]: {
        ...prev[lang],
        [field]: val,
      },
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    // Validation
    if (!scheduleTime) {
      setErrorMessage('Schedule time is required.');
      return;
    }
    if (!startDate) {
      setErrorMessage('Start date is required.');
      return;
    }

    if (scheduleType === 'weekly' && scheduleDays.length === 0) {
      setErrorMessage('Weekly schedule requires at least one day selected.');
      return;
    }

    if (endDate && new Date(endDate) < new Date(startDate)) {
      setErrorMessage('End date cannot be earlier than start date.');
      return;
    }

    if (targetMode === 'single' && !targetUserId) {
      setErrorMessage('Please select a target user for single-user notification.');
      return;
    }

    // At least one language translation required
    const hasTranslation = (['en', 'hi', 'mr'] as const).some(
      (lang) => translations[lang].title.trim() && translations[lang].body.trim()
    );

    if (!hasTranslation) {
      setErrorMessage(
        'At least one language translation (Title and Body) is required.'
      );
      return;
    }

    try {
      setIsSubmitting(true);

      const targetLanguage: NotificationTargetLanguage =
        targetMode === 'single' ? 'all' : (targetMode as NotificationTargetLanguage);

      const notificationPayload = {
        type,
        content_id: contentId || null,
        schedule_type: scheduleType,
        schedule_days: scheduleType === 'weekly' ? scheduleDays : null,
        schedule_time: scheduleTime.length === 5 ? `${scheduleTime}:00` : scheduleTime,
        start_date: startDate,
        end_date: endDate || null,
        target_language: targetLanguage,
        target_user_id: targetMode === 'single' ? targetUserId : null,
        status,
      };

      let notificationId = itemToEdit?.id;

      if (isEdit && notificationId) {
        // 1. Update notification
        const { error: notifErr } = await supabase
          .from('notifications')
          .update(notificationPayload)
          .eq('id', notificationId);

        if (notifErr) throw notifErr;

        // 2. Delete existing translations and re-insert current filled ones
        const { error: delTransErr } = await supabase
          .from('notification_translations')
          .delete()
          .eq('notification_id', notificationId);

        if (delTransErr) throw delTransErr;
      } else {
        // 1. Insert new notification
        const { data: newNotif, error: notifErr } = await supabase
          .from('notifications')
          .insert([notificationPayload])
          .select()
          .single();

        if (notifErr) throw notifErr;
        notificationId = newNotif.id;
      }

      // Insert filled translations
      const transToInsert: Array<{
        notification_id: string;
        language: 'en' | 'hi' | 'mr';
        title: string;
        body: string;
      }> = [];

      (['en', 'hi', 'mr'] as const).forEach((lang) => {
        const t = translations[lang];
        if (t.title.trim() && t.body.trim()) {
          transToInsert.push({
            notification_id: notificationId!,
            language: lang,
            title: t.title.trim(),
            body: t.body.trim(),
          });
        }
      });

      if (transToInsert.length > 0) {
        const { error: transErr } = await supabase
          .from('notification_translations')
          .insert(transToInsert);

        if (transErr) throw transErr;
      }

      toast.success(
        isEdit
          ? 'Notification updated successfully'
          : 'Notification created successfully'
      );

      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Error saving notification:', err);
      const msg = err.message || 'Failed to save notification. Please try again.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-2xl w-full border border-neutral-200 shadow-xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-200/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center border border-orange-200">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-neutral-900">
                {isEdit ? 'Edit Notification' : 'Create Notification'}
              </h2>
              <p className="text-xs text-neutral-500">
                Configure type, audience targeting, schedule frequency, and trilingual copy
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1 text-neutral-400 hover:text-neutral-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-5 flex-1">
          {errorMessage && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="flex-1">{errorMessage}</div>
            </div>
          )}

          {/* Section 1: Type, Content Link & Status */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Type Dropdown */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Notification Type <span className="text-red-500">*</span>
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as NotificationType)}
                  required
                  className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer font-sans"
                >
                  <option value="daily_wisdom">Daily Wisdom (Daily Verse/Quote)</option>
                  <option value="new_content">New Content Announcement</option>
                  <option value="festival">Sacred Festival / Observance</option>
                  <option value="update">Platform System Update</option>
                  <option value="custom">Custom Broadcast</option>
                </select>
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Status <span className="text-red-500">*</span>
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as NotificationStatus)}
                  required
                  className="w-full text-xs bg-neutral-50 hover:bg-white focus:bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all cursor-pointer font-sans"
                >
                  <option value="active">Active (Scheduled to Send)</option>
                  <option value="paused">Paused (Temporarily on Hold)</option>
                  <option value="stopped">Stopped (Terminated)</option>
                </select>
              </div>
            </div>

            {/* Optional Content Link */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-neutral-700">
                  Linked Content Item <span className="text-neutral-400 font-normal">(Optional)</span>
                </label>
                {contentId && (
                  <button
                    type="button"
                    onClick={() => {
                      setContentId('');
                      setIsContentPickerOpen(false);
                    }}
                    className="text-[11px] text-red-600 hover:text-red-700 cursor-pointer"
                  >
                    Clear selection
                  </button>
                )}
              </div>

              {selectedContent && !isContentPickerOpen ? (
                <div className="p-2.5 bg-neutral-50 rounded-xl border border-neutral-200/80 flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 text-[10px] font-semibold uppercase">
                      {selectedContent.type}
                    </span>
                    <span className="text-xs font-medium text-neutral-800 truncate">
                      {selectedContent.title}
                    </span>
                    <span className="text-[10px] text-neutral-400 font-mono truncate">
                      /{selectedContent.slug}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsContentPickerOpen(true)}
                    className="text-xs text-orange-600 hover:text-orange-700 font-medium px-2 py-0.5 rounded bg-white border border-orange-200 cursor-pointer shrink-0 ml-2"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={contentSearch}
                      onChange={(e) => setContentSearch(e.target.value)}
                      placeholder="Search content by title, slug, or type..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                  </div>

                  {isContentPickerOpen && (
                    <div className="max-h-36 overflow-y-auto rounded-lg border border-neutral-200 bg-white divide-y divide-neutral-100">
                      {availableContents
                        .filter(
                          (c) =>
                            !contentSearch.trim() ||
                            c.title.toLowerCase().includes(contentSearch.toLowerCase()) ||
                            c.slug.toLowerCase().includes(contentSearch.toLowerCase())
                        )
                        .slice(0, 15)
                        .map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setContentId(c.id);
                              setIsContentPickerOpen(false);
                            }}
                            className="w-full text-left p-2 hover:bg-neutral-50 flex items-center justify-between text-xs cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-neutral-900 block truncate">
                                {c.title}
                              </span>
                              <span className="text-[10px] text-neutral-400 font-mono block">
                                /{c.slug} • {c.type}
                              </span>
                            </div>
                            {c.id === contentId && (
                              <Check className="w-4 h-4 text-orange-600 shrink-0 ml-2" />
                            )}
                          </button>
                        ))}
                    </div>
                  )}

                  {!isContentPickerOpen && (
                    <button
                      type="button"
                      onClick={() => setIsContentPickerOpen(true)}
                      className="text-[11px] text-orange-600 hover:text-orange-700 font-medium cursor-pointer"
                    >
                      + Link to an existing shloka, story, or sacred topic
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Schedule & Timing */}
          <div className="bg-neutral-50/70 p-4 rounded-xl border border-neutral-200/80 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-800 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-orange-600" />
              <span>Schedule Frequency & Timing</span>
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Schedule Type */}
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Frequency <span className="text-red-500">*</span>
                </label>
                <select
                  value={scheduleType}
                  onChange={(e) => setScheduleType(e.target.value as ScheduleType)}
                  required
                  className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 cursor-pointer"
                >
                  <option value="once">Once (Single Scheduled Dispatch)</option>
                  <option value="daily">Daily (Every Day at Set Time)</option>
                  <option value="weekly">Weekly (Selected Days of Week)</option>
                </select>
              </div>

              {/* Schedule Time */}
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Schedule Time (24h) <span className="text-red-500">*</span>
                </label>
                <input
                  type="time"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  required
                  className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>
            </div>

            {/* Weekly Days Picker */}
            {scheduleType === 'weekly' && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Select Days of the Week <span className="text-red-500">*</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((day) => {
                    const isSelected = scheduleDays.includes(day.value);
                    return (
                      <button
                        key={day.value}
                        type="button"
                        onClick={() => toggleDay(day.value)}
                        className={`px-3 py-1.5 text-xs rounded-lg font-medium transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-orange-600 text-white shadow-2xs font-semibold'
                            : 'bg-white text-neutral-700 border border-neutral-200 hover:bg-neutral-50'
                        }`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Start Date & Optional End Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Start Date <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                  className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  End Date <span className="text-neutral-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Target Audience */}
          <div className="bg-neutral-50/70 p-4 rounded-xl border border-neutral-200/80 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-800 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-orange-600" />
              <span>Target Audience</span>
            </span>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Audience Scope <span className="text-red-500">*</span>
              </label>
              <select
                value={targetMode}
                onChange={(e) => {
                  const val = e.target.value as any;
                  setTargetMode(val);
                  if (val !== 'single') setTargetUserId('');
                }}
                className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 cursor-pointer"
              >
                <option value="all">All Users (All Languages)</option>
                <option value="en">English Learners (target_language: en)</option>
                <option value="hi">Hindi Learners — हिन्दी (target_language: hi)</option>
                <option value="mr">Marathi Learners — मराठी (target_language: mr)</option>
                <option value="single">Single Specific User (target_user_id)</option>
              </select>
            </div>

            {/* Single User Picker */}
            {targetMode === 'single' && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Select Registered User <span className="text-red-500">*</span>
                </label>

                {selectedUser && !isUserPickerOpen ? (
                  <div className="p-2.5 bg-white rounded-lg border border-neutral-200 flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-6 h-6 rounded-full bg-orange-100 text-orange-700 font-bold text-xs flex items-center justify-center shrink-0">
                        {(selectedUser.full_name || selectedUser.email || 'U').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-neutral-900 block truncate">
                          {selectedUser.full_name || 'Anonymous User'}
                        </span>
                        <span className="text-[10px] text-neutral-400 block truncate">
                          {selectedUser.email}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsUserPickerOpen(true)}
                      className="text-xs text-orange-600 hover:text-orange-700 font-medium px-2 py-0.5 rounded bg-neutral-50 border border-neutral-200 cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Search users by name or email..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                      />
                    </div>

                    <div className="max-h-36 overflow-y-auto rounded-lg border border-neutral-200 bg-white divide-y divide-neutral-100">
                      {availableProfiles
                        .filter(
                          (u) =>
                            !userSearch.trim() ||
                            u.full_name?.toLowerCase().includes(userSearch.toLowerCase()) ||
                            u.email?.toLowerCase().includes(userSearch.toLowerCase())
                        )
                        .slice(0, 15)
                        .map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              setTargetUserId(u.id);
                              setIsUserPickerOpen(false);
                            }}
                            className="w-full text-left p-2 hover:bg-neutral-50 flex items-center justify-between text-xs cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-neutral-900 block truncate">
                                {u.full_name || 'Anonymous User'}
                              </span>
                              <span className="text-[10px] text-neutral-400 block truncate">
                                {u.email}
                              </span>
                            </div>
                            {u.id === targetUserId && (
                              <Check className="w-4 h-4 text-orange-600 shrink-0 ml-2" />
                            )}
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 4: Trilingual Translations */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-neutral-800">
                Notification Message Copy <span className="text-red-500">*</span>
              </span>
              <span className="text-[11px] text-neutral-400">At least 1 language required</span>
            </div>

            {/* Language Tabs */}
            <div className="flex items-center gap-1 border-b border-neutral-200">
              <button
                type="button"
                onClick={() => setActiveLangTab('en')}
                className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                  activeLangTab === 'en'
                    ? 'border-orange-600 text-orange-600 font-semibold'
                    : 'border-transparent text-neutral-500 hover:text-neutral-800'
                }`}
              >
                English {translations.en.title && '•'}
              </button>
              <button
                type="button"
                onClick={() => setActiveLangTab('hi')}
                className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer font-sans ${
                  activeLangTab === 'hi'
                    ? 'border-orange-600 text-orange-600 font-semibold'
                    : 'border-transparent text-neutral-500 hover:text-neutral-800'
                }`}
              >
                Hindi (हिन्दी) {translations.hi.title && '•'}
              </button>
              <button
                type="button"
                onClick={() => setActiveLangTab('mr')}
                className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer font-sans ${
                  activeLangTab === 'mr'
                    ? 'border-orange-600 text-orange-600 font-semibold'
                    : 'border-transparent text-neutral-500 hover:text-neutral-800'
                }`}
              >
                Marathi (मराठी) {translations.mr.title && '•'}
              </button>
            </div>

            {/* Active Tab Inputs */}
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Title ({activeLangTab.toUpperCase()})
                </label>
                <input
                  type="text"
                  value={translations[activeLangTab].title}
                  onChange={(e) =>
                    handleTranslationChange(activeLangTab, 'title', e.target.value)
                  }
                  placeholder={
                    activeLangTab === 'en'
                      ? 'e.g. Daily Verse: Discover Inner Peace'
                      : activeLangTab === 'hi'
                      ? 'उदा. दैनिक श्लोक: आन्तरिक शान्ति की खोज'
                      : 'उदा. दैनिक श्लोक: अंतःशांतीचा शोध'
                  }
                  className="w-full text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Message Body ({activeLangTab.toUpperCase()})
                </label>
                <textarea
                  rows={3}
                  value={translations[activeLangTab].body}
                  onChange={(e) =>
                    handleTranslationChange(activeLangTab, 'body', e.target.value)
                  }
                  placeholder={
                    activeLangTab === 'en'
                      ? 'Enter the push notification message body text...'
                      : activeLangTab === 'hi'
                      ? 'अधिसूचना संदेश यहाँ लिखें...'
                      : 'सूचना संदेश येथे लिहा...'
                  }
                  className="w-full text-xs bg-white border border-neutral-200 rounded-lg p-3 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>
            </div>
          </div>

          {/* Form Actions */}
          <div className="pt-4 border-t border-neutral-200/80 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {isSubmitting
                  ? 'Saving...'
                  : isEdit
                  ? 'Save Changes'
                  : 'Create Notification'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
