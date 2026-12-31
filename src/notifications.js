import { LocalNotifications } from '@capacitor/local-notifications';
import { isNativeApp } from './platformStorage.js';

// Android keeps a channel's sound for good, so a new sound needs a new channel id.
const REMINDER_CHANNEL = 'crysta-reminders-v2';
const DAILY_CHANNEL = 'crysta-daily-v2';
const ICON = { smallIcon: 'ic_stat_crysta', iconColor: '#8A8A8A' };

export const notificationId = (type, id) => {
  const seed = `${type}:${String(id)}`;
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = ((hash << 5) - hash + seed.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % 2000000000;
};

export const ensureNotificationPermission = async () => {
  if (!isNativeApp()) return false;
  const current = await LocalNotifications.checkPermissions();
  if (current.display === 'granted') return true;
  const requested = await LocalNotifications.requestPermissions();
  return requested.display === 'granted';
};

export const cancelAlert = async (type, id) => {
  if (!isNativeApp()) return;
  await LocalNotifications.cancel({ notifications: [{ id: notificationId(type, id) }] });
};

export const scheduleReminderAlert = async (reminder) => {
  if (!isNativeApp() || !reminder?.alertEnabled || reminder.done) {
    if (reminder?.id) await cancelAlert('reminder', reminder.id);
    return;
  }
  const date = new Date(`${reminder.date}T${reminder.time || '09:00'}:00`);
  if (Number.isNaN(date.getTime()) || date <= new Date()) return;
  const permitted = await ensureNotificationPermission();
  if (!permitted) return;
  await LocalNotifications.cancel({ notifications: [{ id: notificationId('reminder', reminder.id) }] });
  await LocalNotifications.schedule({
    notifications: [{
      id: notificationId('reminder', reminder.id),
      title: reminder.title || 'Reminder',
      body: 'A reminder is ready for you.',
      schedule: { at: date },
      channelId: REMINDER_CHANNEL,
      ...ICON,
    }],
  });
};

export const scheduleHabitAlert = async (habit) => {
  const today = new Date().toISOString().slice(0, 10);
  const pausedToday = Array.isArray(habit?.pausePeriods) && habit.pausePeriods.some((period) =>
    typeof period?.startDate === 'string' && today >= period.startDate && (!period.endDate || today <= period.endDate)
  );
  if (!isNativeApp() || habit?.archived || pausedToday || !habit?.alertEnabled || !habit?.alertTime) {
    if (habit?.id) await cancelAlert('habit', habit.id);
    return;
  }
  const [hours, minutes] = habit.alertTime.split(':').map(Number);
  const permitted = await ensureNotificationPermission();
  if (!permitted) return;
  await LocalNotifications.cancel({ notifications: [{ id: notificationId('habit', habit.id) }] });
  await LocalNotifications.schedule({
    notifications: [{
      id: notificationId('habit', habit.id),
      title: habit.name || 'Habit',
      body: 'A planned moment for your habit.',
      schedule: { at: nextDailyTime(hours, minutes), every: 'day' },
      channelId: DAILY_CHANNEL,
      ...ICON,
    }],
  });
};

export const scheduleGoalAlert = async (goal) => {
  if (!isNativeApp() || goal?.completed || !goal?.alertEnabled || !goal?.alertTime) {
    if (goal?.id) await cancelAlert('goal', goal.id);
    return;
  }
  const [hours, minutes] = goal.alertTime.split(':').map(Number);
  const permitted = await ensureNotificationPermission();
  if (!permitted) return;
  await LocalNotifications.cancel({ notifications: [{ id: notificationId('goal', goal.id) }] });
  await LocalNotifications.schedule({
    notifications: [{
      id: notificationId('goal', goal.id),
      title: goal.title || 'Goal',
      body: 'A gentle reminder for your goal.',
      schedule: { at: nextDailyTime(hours, minutes), every: 'day' },
      channelId: DAILY_CHANNEL,
      ...ICON,
    }],
  });
};

export const ensureNotificationChannels = async () => {
  if (!isNativeApp()) return;
  // Remove the silent-default channels made by earlier versions.
  await Promise.all(['crysta-reminders', 'crysta-daily'].map((id) =>
    LocalNotifications.deleteChannel({ id }).catch(() => {})));
  await LocalNotifications.createChannel({
    id: REMINDER_CHANNEL,
    sound: 'crysta_reminder.wav',
    name: 'Reminders',
    description: 'One-time reminders created in Crysta.',
    importance: 4,
  });
  await LocalNotifications.createChannel({
    id: DAILY_CHANNEL,
    sound: 'crysta_daily.wav',
    name: 'Daily habits and goals',
    description: 'Optional daily habit and goal alerts.',
    importance: 4,
  });
};

const nextDailyTime = (hours, minutes) => {
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  if (date <= new Date()) date.setDate(date.getDate() + 1);
  return date;
};
