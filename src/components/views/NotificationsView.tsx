import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, Megaphone } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { AuthUser, NotificationItem } from '../../types/medicare';
import { EmptyState, TableSkeleton } from '../ui/Primitives';

interface NotificationsViewProps {
  user: AuthUser;
  onUnreadChange: (count: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function NotificationsView({
  user,
  onUnreadChange,
  onNotify,
}: NotificationsViewProps) {
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [targetRole, setTargetRole] = useState('all');
  const [sending, setSending] = useState(false);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        notifications: NotificationItem[];
        unreadCount: number;
      }>('/api/notifications');
      setNotifications(res.notifications);
      onUnreadChange(res.unreadCount);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load notifications.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const handleMarkRead = async (id: number) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
      loadNotifications();
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiRequest('/api/notifications/mark-all-read', { method: 'POST' });
      onNotify('All notifications marked as read.');
      loadNotifications();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to mark notifications.', 'error');
    }
  };

  const handleAnnounce = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await apiRequest('/api/notifications/announce', {
        method: 'POST',
        body: JSON.stringify({ title, message, targetRole }),
      });
      onNotify('Hospital announcement published.');
      setTitle('');
      setMessage('');
      loadNotifications();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to send announcement.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {user.role === 'admin' && (
        <form
          onSubmit={handleAnnounce}
          className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Megaphone className="w-4 h-4 text-sky-600" />
            <span>Broadcast Hospital Announcement</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Announcement headline..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <select
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">All Hospital Users</option>
                <option value="doctor">Physicians Only</option>
                <option value="receptionist">Receptionists Only</option>
                <option value="patient">Patients Only</option>
              </select>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write announcement details..."
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={sending}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 whitespace-nowrap"
            >
              {sending ? 'Publishing...' : 'Send Announcement'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Bell className="w-4 h-4 text-slate-500" />
          <span>Activity & Alerts</span>
        </div>
        {notifications.some((n) => n.is_read === 0) && (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-700 border border-sky-200 rounded-lg hover:bg-sky-50"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark All Read</span>
          </button>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={5} cols={3} />
      ) : notifications.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="Appointment updates, billing alerts, and hospital announcements will appear here."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 ${
                n.is_read === 0 ? 'bg-sky-50/40' : ''
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                  <span className="capitalize font-medium text-sky-700">{n.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{String(n.created_at).slice(0, 16)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{n.email_status}</span>
                </div>
                <h3 className="mt-1 text-sm font-semibold text-slate-900">{n.title}</h3>
                <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">{n.message}</p>
              </div>
              {n.is_read === 0 && (
                <button
                  type="button"
                  onClick={() => handleMarkRead(n.id)}
                  className="self-start px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-white whitespace-nowrap shrink-0"
                >
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
