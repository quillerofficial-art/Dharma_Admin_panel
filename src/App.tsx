import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import AuthCallback from './pages/AuthCallback';
import Dashboard from './pages/Dashboard';
import Content from './pages/Content';
import ContentForm from './pages/ContentForm';
import Categories from './pages/Categories';
import Subtopics from './pages/Subtopics';
import Featured from './pages/Featured';
import Users from './pages/Users';
import Notifications from './pages/Notifications';
import Settings from './pages/Settings';
import BulkImport from './pages/BulkImport';
import Audio from './pages/Audio';
import Video from './pages/Video';
import { Toaster } from 'react-hot-toast';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              fontSize: '13px',
              borderRadius: '8px',
              border: '1px solid #e5e5e5',
            },
          }}
        />
        <Routes>
          {/* Public Auth Routes */}
          <Route path="/login" element={<Login />} />
          <Route path="/auth/callback" element={<AuthCallback />} />

          {/* Protected Dharma Admin Routes */}
          <Route path="/" element={<Layout />}>
            <Route index element={<Dashboard />} />
            
            {/* Content Module Routes */}
            <Route path="content" element={<Content />} />
            <Route path="content/new" element={<ContentForm mode="create" />} />
            <Route path="content/:id/edit" element={<ContentForm mode="edit" />} />
            <Route path="content/edit/:id" element={<ContentForm mode="edit" />} />

            {/* Other Dharma Modules */}
            <Route path="audio" element={<Audio />} />
            <Route path="video" element={<Video />} />
            <Route path="categories" element={<Categories />} />
            <Route path="subtopics" element={<Subtopics />} />
            <Route path="featured" element={<Featured />} />
            <Route path="users" element={<Users />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="bulk-import" element={<BulkImport />} />
            <Route path="settings" element={<Settings />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
