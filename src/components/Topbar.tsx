import React from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Shield } from 'lucide-react';

const routeNames: Record<string, { title: string; subtitle: string }> = {
  '/': { title: 'Dashboard', subtitle: 'Overview & metrics' },
  '/content': { title: 'Content Management', subtitle: 'Articles, verses & resources' },
  '/content/new': { title: 'Create Content Item', subtitle: 'Compose new shloka, story, or sacred topic' },
  '/audio': { title: 'Audio Management', subtitle: 'Standalone audio library & linked content narrations' },
  '/video': { title: 'Video Management', subtitle: 'Standalone video library & linked content videos' },
  '/categories': { title: 'Categories Management', subtitle: 'Taxonomy and learning domains' },
  '/subtopics': { title: 'Subtopics Management', subtitle: 'Hierarchical learning paths and concepts' },
  '/featured': { title: "Featured & Today's Discovery", subtitle: 'Daily curation and highlighted topics' },
  '/users': { title: 'User Management', subtitle: 'Learners, status & roles' },
  '/notifications': { title: 'Notifications', subtitle: 'Platform broadcasts & system updates' },
  '/settings': { title: 'Settings', subtitle: 'System preferences & configurations' },
};

const Topbar: React.FC = () => {
  const { profile, user } = useAuth();
  const location = useLocation();

  let currentRoute = routeNames[location.pathname];
  if (!currentRoute) {
    if (location.pathname.startsWith('/content/') && location.pathname.includes('/edit')) {
      currentRoute = { title: 'Edit Content Item', subtitle: 'Update translations, verse, or story scenes' };
    } else {
      currentRoute = { title: 'Dharma Admin', subtitle: 'Management Console' };
    }
  }

  const displayName = profile?.full_name || user?.user_metadata?.full_name || user?.user_metadata?.name || 'Administrator';
  const avatarUrl = profile?.avatar_url || user?.user_metadata?.avatar_url || user?.user_metadata?.picture;

  return (
    <header className="h-16 bg-white border-b border-neutral-200/80 px-8 flex items-center justify-between sticky top-0 z-10">
      {/* Route Title & Breadcrumb */}
      <div>
        <h1 className="text-base font-semibold text-neutral-900 leading-tight">
          {currentRoute.title}
        </h1>
        <p className="text-xs text-neutral-500 mt-0.5">
          {currentRoute.subtitle}
        </p>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-4">
        {/* Admin Role Status Pill */}
        <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200/80 text-[11px] font-medium text-emerald-800">
          <Shield className="w-3.5 h-3.5 text-emerald-600" />
          <span>Active Admin</span>
        </div>

        {/* User Mini Profile */}
        <div className="flex items-center gap-3 pl-2 border-l border-neutral-200">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-neutral-200"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-orange-100 text-orange-700 font-bold text-xs flex items-center justify-center border border-orange-200">
              {displayName.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="hidden md:block text-left">
            <p className="text-xs font-semibold text-neutral-800 leading-tight">
              {displayName}
            </p>
            <p className="text-[10px] text-neutral-400 capitalize">
              Role: {profile?.role || 'admin'}
            </p>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Topbar;
