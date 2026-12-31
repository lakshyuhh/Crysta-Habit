import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

const MIGRATION_KEY = 'tracker_migrated_to_preferences_v1';
const storageCache = new Map();

export const isNativeApp = () => Capacitor.isNativePlatform();

const validJsonForKey = (key, raw) => {
  if (raw === null) return null;
  if (key === 'tracker_sound') return raw === 'on' || raw === 'off' ? raw : null;
  if (key === 'tracker_theme') return raw === 'light' || raw === 'dark' ? raw : null;

  try {
    const parsed = JSON.parse(raw);
    if (key === 'tracker_notes') {
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? raw : null;
    }
    if (key === 'tracker_weekly_cut') {
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? raw : null;
    }
    return Array.isArray(parsed) ? raw : null;
  } catch {
    return null;
  }
};

export const initPlatformStorage = async () => {
  if (!isNativeApp()) {
    ['tracker_habits', 'tracker_notes', 'tracker_goals', 'tracker_reminders', 'tracker_theme', 'tracker_weekly_cut', 'tracker_sound'].forEach((key) => {
      storageCache.set(key, localStorage.getItem(key));
    });
    return;
  }

  const keys = ['tracker_habits', 'tracker_notes', 'tracker_goals', 'tracker_reminders', 'tracker_theme', 'tracker_weekly_cut', 'tracker_sound'];
  const migrated = await Preferences.get({ key: MIGRATION_KEY });

  if (migrated.value !== 'true') {
    for (const key of keys) {
      const webValue = localStorage.getItem(key);
      const safeValue = validJsonForKey(key, webValue);
      if (safeValue !== null) {
        await Preferences.set({ key, value: safeValue });
      }
    }
    await Preferences.set({ key: MIGRATION_KEY, value: 'true' });
  }

  for (const key of keys) {
    const nativeValue = await Preferences.get({ key });
    if (nativeValue.value !== null) {
      storageCache.set(key, nativeValue.value);
    } else {
      const legacyValue = localStorage.getItem(key);
      const safeValue = validJsonForKey(key, legacyValue);
      storageCache.set(key, safeValue);
    }
  }

  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
  }
  if ('caches' in window) {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)));
  }
};

export const getPlatformItem = (key) => storageCache.has(key) ? storageCache.get(key) : null;

export const setPlatformItem = async (key, value) => {
  storageCache.set(key, value);

  if (isNativeApp()) {
    await Preferences.set({ key, value });
  } else {
    localStorage.setItem(key, value);
  }
};
