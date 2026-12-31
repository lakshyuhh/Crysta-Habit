# Crysta — Habit Tracker

A clean, cross-platform habit tracking application for Web and Android built with **React**, **Vite**, **Tailwind CSS**, and **Capacitor**.

**Live App:** https://crystahabit.vercel.app

## Features
- **Daily Habit Tracking:** Create, organize, and track daily habits with category support.
- **Smart Reminders:** Local notifications for daily check-ins and habit reminders.
- **Backup & Restore:** Export and import your habit data as JSON backups, plus a Trash view for recovering deleted habits.
- **Custom Themes:** Switch themes seamlessly with responsive mobile-first UI and pull-to-refresh.
- **Cross-Platform:** Runs as a web app / PWA and packages natively for Android via Capacitor.

## Tech Stack
- **Frontend:** React, Vite, Tailwind CSS, Lucide Icons
- **Mobile:** Capacitor (Android, Local Notifications, Filesystem, Preferences, Share)
- **Testing & Linting:** Vitest, Oxlint

## Getting Started
```bash
npm install
npm run dev
```

To build for production or sync with Android:
```bash
npm run build
npm run android:sync
```
