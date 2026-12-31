import React from 'react';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { getPlatformItem, isNativeApp } from './platformStorage.js';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('Crysta encountered an application error.', error);
  }

  downloadBackup = async () => {
    const snapshot = {};
    const keys = ['tracker_habits', 'tracker_notes', 'tracker_goals', 'tracker_reminders', 'tracker_theme', 'tracker_weekly_cut'];

    if (isNativeApp()) {
      keys.forEach((key) => {
        const value = getPlatformItem(key);
        if (value !== null) snapshot[key] = value;
      });
    } else {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (key) snapshot[key] = localStorage.getItem(key);
      }
    }

    const text = JSON.stringify({
      app: 'Crysta',
      type: 'recovery-snapshot',
      exportedAt: new Date().toISOString(),
      data: snapshot,
    }, null, 2);

    if (isNativeApp()) {
      try {
        const filename = `crysta-recovery-${new Date().toISOString().slice(0, 10)}.json`;
        const result = await Filesystem.writeFile({
          path: filename,
          data: text,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
        });
        await Share.share({ title: 'Crysta recovery backup', url: result.uri, dialogTitle: 'Download recovery backup' });
      } catch (error) {
        console.error('Could not share recovery backup.', error);
      }
      return;
    }

    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `crysta-recovery-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  reloadApp = () => window.location.reload();

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="error-screen">
        <section className="error-card" role="alert">
          <div className="error-mark" aria-hidden="true">C</div>
          <p className="eyebrow">Crysta recovery</p>
          <h1>We could not open Crysta</h1>
          <p>Your saved data has not been overwritten. Reload or download a recovery backup before trying another change.</p>
          <div className="error-actions">
            <button type="button" className="goal-button" onClick={this.reloadApp}>Reload</button>
            <button type="button" className="data-action-button" onClick={this.downloadBackup}>Download backup</button>
          </div>
        </section>
      </main>
    );
  }
}
