// Dharma Admin Panel Types

export type UserRole = 'admin' | 'user' | 'moderator';
export type UserStatus = 'active' | 'disabled' | 'inactive' | 'suspended';

export interface AdminProfile {
  id: string;
  role: 'admin';
  status: 'active' | 'disabled' | 'inactive' | 'suspended';
  full_name?: string;
  email?: string;
  avatar_url?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

export interface UserProfile {
  id: string;
  role: string;
  status: string;
  full_name?: string | null;
  email?: string | null;
  avatar_url?: string | null;
  app_language?: string | null;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

export interface AdminUserStats {
  total_reads: number;
  saved_count: number;
  unread_notifications: number;
  [key: string]: any;
}

export interface DharmaDashboardStats {
  total_users: number;
  active_users: number;
  total_content: number;
  published_content: number;
  draft_content: number;
  total_reads: number;
  total_saves: number;
  total_notifications_sent: number;
  [key: string]: any;
}

export type ContentType =
  | 'question'
  | 'shloka'
  | 'story'
  | 'deity'
  | 'festival'
  | 'tradition'
  | 'philosophy'
  | 'scripture'
  | 'symbol'
  | 'temple'
  | 'discovery'
  | 'audio'
  | 'video';
export type VideoFormat = 'short' | 'long';
export type ContentStatus = 'draft' | 'published' | 'archived';

export interface ContentItem {
  id: string;
  category_id?: string | null;
  subtopic_id?: string | null;
  type: ContentType;
  video_format?: VideoFormat | null;
  slug: string;
  status: ContentStatus;
  published_at?: string | null;
  reading_time_minutes?: number | null;
  sort_order: number;
  is_multi_scene: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ContentTranslation {
  id?: string;
  content_id?: string;
  language: 'en' | 'hi' | 'mr' | string;
  title: string;
  short_intro?: string | null;
  body?: string | null;
  deep_explanation?: string | null;
  source?: string | null;
}

export interface Shloka {
  content_id: string;
  chapter?: string | number | null;
  verse?: string | number | null;
  sanskrit: string;
}

export interface StoryScene {
  id: string;
  content_id: string;
  scene_number: number;
  translations?: StorySceneTranslation[];
}

export interface StorySceneTranslation {
  id?: string;
  scene_id?: string;
  language: 'en' | 'hi' | 'mr' | string;
  title?: string | null;
  body: string;
}

export interface Category {
  id: string;
  slug: string;
  name_en: string;
  name_hi: string;
  name_mr: string;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface Subtopic {
  id: string;
  category_id: string;
  slug: string;
  name_en: string;
  name_hi: string;
  name_mr: string;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  categories?: {
    id: string;
    slug: string;
    name_en: string;
    name_hi?: string | null;
    name_mr?: string | null;
  } | null;
}

export interface ContentItemWithDetails extends ContentItem {
  content_translations?: ContentTranslation[];
  translations?: ContentTranslation[];
  categories?: {
    id: string;
    slug: string;
    name_en?: string | null;
    name_hi?: string | null;
  } | null;
  subtopics?: {
    id: string;
    slug: string;
  } | null;
}

export type FeaturedSection =
  | 'today_discovery'
  | 'explore_more_today'
  | 'recommended'
  | 'popular';

export type FeaturedLanguage = 'en' | 'hi' | 'mr';

export interface FeaturedContentItem {
  id: string;
  section: FeaturedSection;
  content_id: string;
  language: FeaturedLanguage;
  sort_order: number;
  active_from?: string | null;
  active_to?: string | null;
  is_active: boolean;
  created_at?: string;
  content_items?: {
    id: string;
    type: string;
    slug: string;
    status: string;
    content_translations?: Array<{
      language: string;
      title: string;
      short_intro?: string | null;
    }>;
  } | null;
}

export type NotificationType =
  | 'daily_wisdom'
  | 'new_content'
  | 'festival'
  | 'update'
  | 'custom';

export type ScheduleType = 'once' | 'daily' | 'weekly';

export type NotificationStatus = 'active' | 'paused' | 'stopped';

export type NotificationTargetLanguage = 'all' | 'en' | 'hi' | 'mr';

export interface NotificationTranslation {
  id?: string;
  notification_id?: string;
  language: 'en' | 'hi' | 'mr';
  title: string;
  body: string;
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  content_id?: string | null;
  schedule_type: ScheduleType;
  schedule_days?: number[] | null;
  schedule_time: string;
  start_date: string;
  end_date?: string | null;
  target_language: NotificationTargetLanguage;
  target_user_id?: string | null;
  status: NotificationStatus;
  created_at?: string;
  updated_at?: string;
  notification_translations?: NotificationTranslation[];
  profiles?: {
    id: string;
    full_name?: string | null;
    email?: string | null;
  } | null;
  content_items?: {
    id: string;
    type: string;
    slug: string;
  } | null;
}

export type AudioLanguage = 'hi' | 'en' | 'mr' | 'sa';

export interface ContentMediaItem {
  id: string;
  content_id: string;
  media_type: string;
  language: AudioLanguage | string;
  media_url: string;
  thumbnail_url?: string | null;
  duration_seconds: number | null;
  transcript: string | null;
  created_at?: string;
  content_items?: {
    id: string;
    type: string;
    video_format?: VideoFormat | null;
    slug: string;
    status: string;
    content_translations?: Array<{
      language: string;
      title: string;
      short_intro?: string | null;
    }>;
  } | null;
}



