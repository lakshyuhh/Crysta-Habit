// Pull down from the top of any page to refresh. The three layers of the Crysta crystal assemble as you pull.
import { confirmDialog } from './dialog.js';
import { chime } from './feedback.js';

const KEY = 'crysta_resume';
const TRIGGER = 80;

const readResumeTab = () => {
  try {
    const tab = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return tab;
  } catch {
    return null;
  }
};

// Set only right after a pull to refresh: the page to return to.
export const resumeTab = readResumeTab();

export const startPullRefresh = () => {
  const indicator = document.createElement('div');
  indicator.className = 'pull-crystal';
  indicator.setAttribute('role', 'status');
  indicator.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">
    <polygon points="50,3 67,46 50,58 33,46"/>
    <polygon points="50,52 78,63 50,75 22,63"/>
    <polygon points="50,70 86,80 50,96 14,80"/>
  </svg><span></span>`;
  document.body.appendChild(indicator);
  const label = indicator.querySelector('span');

  let start = null;
  let distance = 0;
  let busy = false;

  const draw = () => {
    const progress = Math.min(distance / TRIGGER, 1);
    indicator.style.setProperty('--pull', progress);
    indicator.style.translate = `-50% ${Math.min(distance, TRIGGER + 30)}px`;
    indicator.classList.toggle('ready', progress === 1);
    label.textContent = progress === 1 ? 'Release to refresh' : 'Pull to refresh';
  };

  const reset = () => {
    start = null;
    distance = 0;
    indicator.classList.remove('pulling', 'ready');
    indicator.style.translate = '';
  };

  // Text typed by the user that a refresh would throw away.
  document.addEventListener('input', (event) => {
    if (event.target.matches?.('textarea, input[type="text"]')) event.target.dataset.typed = 'yes';
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest?.('button[type="submit"], .save-button')) return;
    document.querySelectorAll('[data-typed]').forEach((field) => delete field.dataset.typed);
  });

  const refresh = async () => {
    busy = true;
    const unsaved = [...document.querySelectorAll('[data-typed]')].some((field) => field.value.trim());
    if (unsaved && !(await confirmDialog({ title: 'Refresh now?', message: 'Text you typed but have not saved will be lost.', action: 'Refresh' }))) {
      busy = false;
      reset();
      return;
    }
    indicator.classList.remove('pulling');
    indicator.classList.add('refreshing');
    indicator.style.translate = `-50% ${TRIGGER}px`;
    label.textContent = 'Refreshing';
    chime();
    try {
      sessionStorage.setItem(KEY, document.querySelector('.app-shell')?.dataset.tab || 'dashboard');
    } catch {
      // Without session storage the app simply opens on Today.
    }
    setTimeout(() => window.location.reload(), 700);
  };

  window.addEventListener('touchstart', (event) => {
    const blocked = event.target.closest?.('.dialog-backdrop, .mobile-more-menu, .menu-backdrop, textarea, input');
    if (busy || blocked || event.touches.length !== 1 || window.scrollY > 0) return;
    start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  }, { passive: true });

  window.addEventListener('touchmove', (event) => {
    if (!start || busy) return;
    const dx = event.touches[0].clientX - start.x;
    const dy = event.touches[0].clientY - start.y;
    if (event.touches.length !== 1 || dy <= 0 || window.scrollY > 0 || (distance === 0 && Math.abs(dx) > dy)) {
      reset();
      return;
    }
    if (event.cancelable) event.preventDefault();
    distance = dy * 0.5;
    indicator.classList.add('pulling');
    draw();
  }, { passive: false });

  window.addEventListener('touchend', () => {
    if (!start || busy) return;
    start = null;
    if (distance >= TRIGGER) refresh();
    else reset();
  });
  window.addEventListener('touchcancel', () => { if (!busy) reset(); });
};
