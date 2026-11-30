import { graphql } from '@/shared/api/graphql';
import { patch } from '@/shared/api/http';
import type { AppNotification, MarkAllNotificationsReadResult, NotificationBadge } from './types';

export const notificationApi = {
  badges: async () => (await graphql<{ notificationBadges: NotificationBadge }>(
    'query NotificationBadges { notificationBadges { unreadCount hasUnread } }',
  )).notificationBadges,
  markRead: (id: string) => patch<AppNotification>(`/notifications/${id}/read`),
  markAllRead: () => patch<MarkAllNotificationsReadResult>('/notifications/read-all'),
};
