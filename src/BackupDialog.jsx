import { notify } from './dialog.js';

export default function BackupDialog({ backup, onClose }) {
  const share = async () => {
    try {
      await backup.share();
    } catch (error) {
      if (error?.name === 'AbortError' || /cancel/i.test(error?.message || '')) return;
      notify('The backup could not be shared.');
    }
  };

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="remove-dialog" role="dialog" aria-modal="true" aria-label="Backup" onClick={(event) => event.stopPropagation()}>
        <h3>{backup.title}</h3>
        <p className="backup-path">{backup.detail}</p>
        {backup.share && <button type="button" className="primary" onClick={share}>Share</button>}
        <button type="button" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
