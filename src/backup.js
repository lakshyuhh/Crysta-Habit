import { registerPlugin } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isNativeApp } from './platformStorage.js';

// Implemented in android/app/src/main/java/com/crysta/app/DownloadsPlugin.java
const Downloads = registerPlugin('Downloads');

export const saveBackup = async (text, date) => {
  const filename = `crysta-backup-${date}.json`;

  if (isNativeApp()) {
    // A private copy that the share sheet is allowed to read.
    const copy = await Filesystem.writeFile({ path: filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    const share = () => Share.share({ title: 'Crysta backup', url: copy.uri, dialogTitle: 'Share Crysta backup' });
    try {
      const saved = await Downloads.save({ filename, data: text });
      return { title: 'Backup saved', detail: `Downloads/${saved.filename}`, share };
    } catch {
      // Android 9 and older, or the save failed: offer sharing and say so.
      return { title: 'Not saved to Downloads', detail: 'Share the backup to Files, Drive or a chat to keep a copy.', share };
    }
  }

  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  // Browsers refuse to share .json files, so the shared copy is a .txt with the same contents.
  const file = new File([text], `crysta-backup-${date}.txt`, { type: 'text/plain' });
  const canShare = Boolean(navigator.canShare?.({ files: [file] }));
  return {
    title: 'Backup downloaded',
    detail: `Look for ${filename} in your Downloads folder.`,
    share: canShare ? () => navigator.share({ title: 'Crysta backup', files: [file] }) : null,
  };
};
