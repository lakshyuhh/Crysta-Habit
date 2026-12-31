// Themed replacement for window.confirm and window.alert.
const open = (title, message, buttons) => new Promise((resolve) => {
  const host = document.querySelector('.app-shell') || document.body;
  const backdrop = document.createElement('div');
  backdrop.className = 'dialog-backdrop crysta-dialog';
  const box = document.createElement('div');
  box.className = 'remove-dialog';
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', title);
  const heading = document.createElement('h3');
  heading.textContent = title;
  const text = document.createElement('p');
  text.textContent = message;
  box.append(heading, text);

  const previous = document.activeElement;
  const close = (value) => {
    window.removeEventListener('crysta-back', onBack, true);
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
    previous?.focus?.();
    resolve(value);
  };
  // Android back and Escape close the dialog only.
  const onBack = (event) => { event.stopImmediatePropagation(); close(false); };
  const onKey = (event) => { if (event.key === 'Escape') close(false); };

  buttons.forEach(({ label, value, style }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (style) button.className = style;
    button.addEventListener('click', () => close(value));
    box.append(button);
  });

  backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(false); });
  window.addEventListener('crysta-back', onBack, true);
  document.addEventListener('keydown', onKey);
  backdrop.append(box);
  host.append(backdrop);
  box.querySelector('button:last-child').focus();
});

export const confirmDialog = ({ title, message, action }) => open(title, message, [
  { label: action, value: true, style: action === 'Restore' || action === 'Refresh' ? 'primary' : 'danger' },
  { label: 'Cancel', value: false },
]);

export const notify = (message) => {
  // Ignore repeats, for example from React running a state update twice.
  if (document.querySelector('.crysta-dialog [aria-label="Crysta"]')) return Promise.resolve();
  return open('Crysta', message, [{ label: 'OK', value: true, style: 'primary' }]);
};
