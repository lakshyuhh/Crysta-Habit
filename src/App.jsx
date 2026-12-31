import React, { useState, useEffect, useRef } from 'react';
import CategorySelect from './CategorySelect.jsx';
import TrashPage from './TrashPage.jsx';
import HelpPage from './HelpPage.jsx';
import BackupDialog from './BackupDialog.jsx';
import { saveBackup } from './backup.js';
import { confirmDialog, notify } from './dialog.js';
import { resumeTab } from './pullRefresh.js';
import { isSoundOn, setSoundOn } from './feedback.js';
import { getPlatformItem, setPlatformItem, isNativeApp } from './platformStorage.js';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { App as CapacitorApp } from '@capacitor/app';
import {
  calculateCombinedPeriodStats,
  calculateGoalPeriodStats,
  calculateHabitPeriodStats,
  getDateRange,
  getUnreadableStorageKeys,
  isYearWrapVisible,
} from './dataUtils.js';
import {
  cancelAlert,
  ensureNotificationChannels,
  ensureNotificationPermission,
  scheduleHabitAlert,
  scheduleGoalAlert,
  scheduleReminderAlert,
} from './notifications.js';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  CheckCircle2,
  Calendar as CalendarIcon,
  BarChart2,
  Plus,
  Trash2,
  Edit3,
  Sun,
  Moon,
  Award,
  Bell,
  TrendingUp,
  FileText,
  Ellipsis,
  Star,
  ChevronLeft,
  ChevronRight,
  Share2,
  Download,
  Upload,
  Volume2,
  VolumeX,
  LifeBuoy,
} from 'lucide-react';

const daysOfWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const CrystalIcon = ({ className = '' }) => (
  <svg className={className} viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
    <path d="M50 70 86 80 50 96 14 80Z" opacity=".35" />
    <path d="M50 52 78 63 50 75 22 63Z" opacity=".65" />
    <path d="M50 3 67 46 50 58 33 46Z" />
  </svg>
);

const getIsoDate = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().split('T')[0];

const getWeekStart = (date) => {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
};

const getWeekDates = (weekStart) => {
  const start = typeof weekStart === 'string'
    ? new Date(`${weekStart}T00:00:00`)
    : weekStart;
  return daysOfWeek.map((_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return getIsoDate(date);
  });
};

const formatWeekRange = (weekDates) => {
  const start = new Date(`${weekDates[0]}T00:00:00`);
  const end = new Date(`${weekDates[6]}T00:00:00`);
  const startText = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endText = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `${startText} - ${endText}`;
};

const getDayKey = (dateStr) => {
  const date = new Date(`${dateStr}T00:00:00`);
  return weekdayNames[date.getDay()];
};

const formatPrettyDate = (dateStr) => {
  const date = new Date(`${dateStr}T00:00:00`);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  }).format(date);
};

const loadSavedArray = (key, normalize) => {
  try {
    const saved = getPlatformItem(key);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item === 'object').map(normalize) : [];
  } catch {
    return [];
  }
};

const validateImportData = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (value.app !== 'Crysta' || value.version !== 1 || !value.data || typeof value.data !== 'object') return false;

  const { habits, dailyNotes, goals, reminders, theme } = value.data;
  if (!Array.isArray(habits) || !Array.isArray(goals) || !Array.isArray(reminders)) return false;
  if (!dailyNotes || typeof dailyNotes !== 'object' || Array.isArray(dailyNotes)) return false;
  if (theme !== undefined && theme !== 'light' && theme !== 'dark') return false;

  if (!habits.every((habit) =>
    habit && typeof habit === 'object' &&
    typeof habit.name === 'string' &&
    typeof habit.category === 'string' &&
    (habit.checkDates === undefined || (habit.checkDates && typeof habit.checkDates === 'object' && !Array.isArray(habit.checkDates))) &&
    (habit.weekdays === undefined || (Array.isArray(habit.weekdays) && habit.weekdays.every((day) => daysOfWeek.includes(day)))) &&
    (habit.scheduleChanges === undefined || (Array.isArray(habit.scheduleChanges) && habit.scheduleChanges.every((change) =>
      change && typeof change.effectiveFrom === 'string' && Array.isArray(change.weekdays)
    ))) &&
    (habit.pausePeriods === undefined || (Array.isArray(habit.pausePeriods) && habit.pausePeriods.every((period) =>
      period && typeof period.startDate === 'string' && (period.endDate === null || period.endDate === undefined || typeof period.endDate === 'string')
    )))
  )) return false;

  if (!goals.every((goal) =>
    goal && typeof goal === 'object' &&
    typeof goal.title === 'string' &&
    typeof goal.startDate === 'string' &&
    typeof goal.targetDate === 'string' &&
    (goal.dailyTrack === undefined || (goal.dailyTrack && typeof goal.dailyTrack === 'object' && !Array.isArray(goal.dailyTrack)))
  )) return false;

  if (!reminders.every((reminder) =>
    reminder && typeof reminder === 'object' &&
    typeof reminder.title === 'string' &&
    typeof reminder.date === 'string' &&
    typeof reminder.time === 'string'
  )) return false;

  if (!Object.entries(dailyNotes).every(([date, note]) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) && typeof note === 'string'
  )) return false;

  return true;
};

const loadSavedNotes = () => {
  try {
    const saved = getPlatformItem('tracker_notes');
    if (!saved) return {};
    const parsed = JSON.parse(saved);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    return Object.fromEntries(
      Object.entries(parsed).filter(([date, note]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(date) && typeof note === 'string'
      )
    );
  } catch {
    return {};
  }
};

const isDateInRange = (dateStr, startDate, endDate) => {
  if (!dateStr) return false;
  const current = new Date(`${dateStr}T00:00:00`);
  const start = new Date(`${startDate || dateStr}T00:00:00`);
  const end = new Date(`${endDate || dateStr}T00:00:00`);
  return current >= start && current <= end;
};

const getGoalProgress = (goal) => {
  const startDate = goal?.startDate || goal?.createdAt || getIsoDate(new Date());
  const targetDate = goal?.targetDate || getIsoDate(new Date());
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${targetDate}T00:00:00`);
  const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
  const dailyTrack = goal?.dailyTrack || {};
  const checkedDates = Object.keys(dailyTrack).filter((dateKey) => {
    const date = new Date(`${dateKey}T00:00:00`);
    return date >= start && date <= end && Boolean(dailyTrack[dateKey]);
  });

  const checkedCount = checkedDates.length;
  const percent = Math.min(100, Math.round((checkedCount / totalDays) * 100));

  return {
    checkedCount,
    totalDays,
    percent,
    completed: percent >= 100,
  };
};

const isGoalCompleted = (goal) => Boolean(goal?.completed) || getGoalProgress(goal).completed;

const allWeekdays = [...daysOfWeek];

const getHabitWeekdays = (habit, dateKey) => {
  if (!dateKey) return [...(habit?.weekdays || allWeekdays)];
  const changes = Array.isArray(habit?.scheduleChanges) ? habit.scheduleChanges : [];
  const applicable = changes
    .filter((change) => typeof change?.effectiveFrom === 'string' && change.effectiveFrom <= dateKey)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return applicable[0]?.weekdays && Array.isArray(applicable[0].weekdays)
    ? [...applicable[0].weekdays]
    : [...(habit?.weekdays || allWeekdays)];
};

const isHabitPausedOnDate = (habit, dateKey) => {
  if (!habit || !dateKey) return false;
  const periods = Array.isArray(habit.pausePeriods) ? habit.pausePeriods : [];
  return periods.some((period) => {
    const start = period?.startDate;
    const end = period?.endDate || '9999-12-31';
    return typeof start === 'string' && dateKey >= start && dateKey <= end;
  });
};

const isHabitPlannedOnDate = (habit, dateKey) => {
  if (!habit || !dateKey) return false;
  if (habit.createdAt && dateKey < habit.createdAt) return false;
  if (isHabitPausedOnDate(habit, dateKey)) return false;
  return getHabitWeekdays(habit, dateKey).includes(getDayKey(dateKey));
};

const getHabitMonthStats = (habit, monthStart) => {
  const start = new Date(monthStart.getFullYear(), monthStart.getMonth(), 1);
  const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0);
  const today = new Date();
  const end = start.getMonth() === today.getMonth() && start.getFullYear() === today.getFullYear()
    ? today
    : monthEnd;
  const firstDate = habit.createdAt && habit.createdAt > getIsoDate(start)
    ? habit.createdAt
    : getIsoDate(start);
  if (firstDate > getIsoDate(end)) return { planned: 0, checked: 0, rate: 0 };

  const plannedDates = getDateRange(firstDate, getIsoDate(end)).filter((dateKey) =>
    isHabitPlannedOnDate(habit, dateKey)
  );
  const checked = plannedDates.filter((dateKey) => Boolean(habit.checkDates?.[dateKey])).length;
  return {
    planned: plannedDates.length,
    checked,
    rate: plannedDates.length > 0 ? Math.round((checked / plannedDates.length) * 100) : 0,
  };
};

export default function App() {
  const [activeTab, setActiveTab] = useState(resumeTab || 'dashboard');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [habitToRemove, setHabitToRemove] = useState(null);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false);
  const [savedBackup, setSavedBackup] = useState(null);
  const [soundOn, setSoundState] = useState(isSoundOn);
  const toggleSound = () => {
    setSoundOn(!soundOn);
    setSoundState(!soundOn);
  };
  useEffect(() => {
    if (!isNativeApp()) return undefined;

    const handleBack = () => {
      if (habitToRemove) {
        setHabitToRemove(null);
      } else if (savedBackup) {
        setSavedBackup(null);
      } else if (mobileMoreOpen) {
        setMobileMoreOpen(false);
      } else if (activeTab !== 'dashboard') {
        setActiveTab('dashboard');
      } else {
        CapacitorApp.exitApp();
      }
    };

    window.addEventListener('crysta-back', handleBack);
    return () => window.removeEventListener('crysta-back', handleBack);
  }, [activeTab, mobileMoreOpen, habitToRemove, savedBackup]);
  const importFileRef = useRef(null);
  const wrapTrackRef = useRef(null);
  const wrapDragRef = useRef({ active: false, startX: 0, startScroll: 0 });
  const blockedStorageKeysRef = useRef(getUnreadableStorageKeys({
    getItem: getPlatformItem,
  }));
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return getPlatformItem('tracker_theme') !== 'light';
    } catch {
      return true;
    }
  });

  const [habits, setHabits] = useState(() => loadSavedArray('tracker_habits', (habit) => {
    const legacyDays = habit.days && typeof habit.days === 'object' && !Array.isArray(habit.days)
      ? habit.days
      : {};
    const checkDates = habit.checkDates && typeof habit.checkDates === 'object' && !Array.isArray(habit.checkDates)
      ? { ...habit.checkDates }
      : {};
    const checkDateKeys = Object.keys(checkDates).sort();
    const weekdays = Array.isArray(habit.weekdays) && habit.weekdays.length > 0
      ? habit.weekdays.filter((day) => daysOfWeek.includes(day))
      : Object.keys(legacyDays).length > 0
        ? daysOfWeek.filter((day) => Boolean(legacyDays[day]))
        : [...allWeekdays];

    if (Object.keys(checkDates).length === 0 && Object.keys(legacyDays).length > 0) {
      const currentWeekDates = getWeekDates(getWeekStart(new Date()));
      daysOfWeek.forEach((day, index) => {
        if (legacyDays[day]) checkDates[currentWeekDates[index]] = true;
      });
    }

    return {
      ...habit,
      name: typeof habit.name === 'string' ? habit.name : '',
      category: typeof habit.category === 'string' ? habit.category : 'Habit',
      starred: Boolean(habit.starred),
      archived: Boolean(habit.archived),
      deletedAt: typeof habit.deletedAt === 'string' ? habit.deletedAt : null,
      archivedAt: typeof habit.archivedAt === 'string' ? habit.archivedAt : null,
      createdAt: typeof habit.createdAt === 'string'
        ? habit.createdAt
        : (checkDateKeys[0] || getIsoDate(new Date())),
      weekdays: weekdays.length > 0 ? weekdays : [...allWeekdays],
      scheduleChanges: Array.isArray(habit.scheduleChanges) ? habit.scheduleChanges : [],
      pausePeriods: Array.isArray(habit.pausePeriods) ? habit.pausePeriods : [],
      alertEnabled: Boolean(habit.alertEnabled),
      alertTime: typeof habit.alertTime === 'string' ? habit.alertTime : '08:00',
      checkDates,
    };
  }));

  const [dailyNotes, setDailyNotes] = useState(loadSavedNotes);

  const [goals, setGoals] = useState(() => loadSavedArray('tracker_goals', (goal) => ({
    ...goal,
    title: typeof goal.title === 'string' ? goal.title : '',
    startDate: goal.startDate || goal.createdAt || getIsoDate(new Date()),
    targetDate: goal.targetDate || getIsoDate(new Date()),
    completed: Boolean(goal.completed),
    starred: Boolean(goal.starred),
    alertEnabled: Boolean(goal.alertEnabled),
    alertTime: typeof goal.alertTime === 'string' ? goal.alertTime : '08:00',
    dailyTrack: goal.dailyTrack && typeof goal.dailyTrack === 'object' && !Array.isArray(goal.dailyTrack)
      ? goal.dailyTrack
      : {},
  })));

  const [reminders, setReminders] = useState(() => loadSavedArray('tracker_reminders', (reminder) => ({
    ...reminder,
    title: typeof reminder.title === 'string' ? reminder.title : '',
    date: typeof reminder.date === 'string' ? reminder.date : getIsoDate(new Date()),
    time: typeof reminder.time === 'string' ? reminder.time : '08:00',
    done: Boolean(reminder.done),
    alertEnabled: Boolean(reminder.alertEnabled),
  })));

  const [newHabitName, setNewHabitName] = useState('');
  const [newHabitCategory, setNewHabitCategory] = useState('Habit');
  const [newHabitWeekdays, setNewHabitWeekdays] = useState([...allWeekdays]);
  const [newHabitAlertEnabled, setNewHabitAlertEnabled] = useState(false);
  const [newHabitAlertTime, setNewHabitAlertTime] = useState('08:00');
  const [selectedDate, setSelectedDate] = useState(getIsoDate(new Date()));
  const [selectedWeekStart, setSelectedWeekStart] = useState(() => getIsoDate(getWeekStart(new Date())));
  const [analysisMonth, setAnalysisMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [analysisPeriod, setAnalysisPeriod] = useState('week');
  const [wrapYear, setWrapYear] = useState(() => new Date().getFullYear());
  const [wrapCardIndex, setWrapCardIndex] = useState(0);
  const [wrapLocalDate, setWrapLocalDate] = useState(() => new Date());
  const [crystalCelebrating, setCrystalCelebrating] = useState(false);

  useEffect(() => {
    const limit = getIsoDate(new Date(Date.now() - 30 * 86400000));
    if (habits.some((habit) => habit.deletedAt && habit.deletedAt <= limit)) {
      setHabits((prev) => prev.filter((habit) => !(habit.deletedAt && habit.deletedAt <= limit)));
    }
  }, [habits]);

  const [weeklyCutState, setWeeklyCutState] = useState(() => {
    try {
      const saved = JSON.parse(getPlatformItem('tracker_weekly_cut') || '{}');
      return saved && typeof saved === 'object' && !Array.isArray(saved)
        ? saved
        : {};
    } catch {
      return {};
    }
  });
  const [currentNoteText, setCurrentNoteText] = useState('');
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [newGoalDate, setNewGoalDate] = useState('');
  const [newGoalAlertEnabled, setNewGoalAlertEnabled] = useState(false);
  const [newGoalAlertTime, setNewGoalAlertTime] = useState('08:00');
  const [newReminderTitle, setNewReminderTitle] = useState('');
  const [newReminderDate, setNewReminderDate] = useState(getIsoDate(new Date()));
  const [newReminderTime, setNewReminderTime] = useState('08:00');
  const [newReminderAlertEnabled, setNewReminderAlertEnabled] = useState(false);

  useEffect(() => {
    if (blockedStorageKeysRef.current.has('tracker_habits')) return;
    setPlatformItem('tracker_habits', JSON.stringify(habits)).catch(() => {});
  }, [habits]);
  useEffect(() => {
    if (blockedStorageKeysRef.current.has('tracker_notes')) return;
    setPlatformItem('tracker_notes', JSON.stringify(dailyNotes)).catch(() => {});
  }, [dailyNotes]);
  useEffect(() => {
    if (blockedStorageKeysRef.current.has('tracker_goals')) return;
    setPlatformItem('tracker_goals', JSON.stringify(goals)).catch(() => {});
  }, [goals]);
  useEffect(() => {
    if (blockedStorageKeysRef.current.has('tracker_reminders')) return;
    setPlatformItem('tracker_reminders', JSON.stringify(reminders)).catch(() => {});
  }, [reminders]);

  useEffect(() => {
    if (blockedStorageKeysRef.current.has('tracker_theme')) return;
    setPlatformItem('tracker_theme', darkMode ? 'dark' : 'light').catch(() => {});
  }, [darkMode]);

  useEffect(() => {
    if (blockedStorageKeysRef.current.has('tracker_weekly_cut')) return;
    setPlatformItem('tracker_weekly_cut', JSON.stringify(weeklyCutState)).catch(() => {});
  }, [weeklyCutState]);

  useEffect(() => {
    setCurrentNoteText(dailyNotes[selectedDate] || '');
  }, [selectedDate, dailyNotes]);

  useEffect(() => {
    const refreshLocalDate = () => setWrapLocalDate(new Date());
    const interval = window.setInterval(refreshLocalDate, 60 * 1000);
    window.addEventListener('focus', refreshLocalDate);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshLocalDate);
    };
  }, []);

  useEffect(() => {
    if (!isNativeApp()) return;

    let active = true;
    (async () => {
      await ensureNotificationChannels();
      const permission = await LocalNotifications.checkPermissions();
      if (!active || permission.display !== 'granted') return;

      await Promise.all(reminders.map((reminder) => reminder.alertEnabled
        ? scheduleReminderAlert(reminder)
        : cancelAlert('reminder', reminder.id)));
      await Promise.all(habits.map((habit) => habit.alertEnabled
        ? scheduleHabitAlert(habit)
        : cancelAlert('habit', habit.id)));
      await Promise.all(goals.map((goal) => goal.alertEnabled
        ? scheduleGoalAlert(goal)
        : cancelAlert('goal', goal.id)));
    })();

    return () => { active = false; };
  }, [reminders, habits, goals]);

  const toggleNewReminderAlert = async (enabled) => {
    if (enabled && !(await ensureNotificationPermission())) {
      setNewReminderAlertEnabled(false);
      return;
    }
    setNewReminderAlertEnabled(enabled);
  };

  const toggleNewHabitAlert = async (enabled) => {
    if (enabled && !(await ensureNotificationPermission())) {
      setNewHabitAlertEnabled(false);
      return;
    }
    setNewHabitAlertEnabled(enabled);
  };

  const toggleNewGoalAlert = async (enabled) => {
    if (enabled && !(await ensureNotificationPermission())) {
      setNewGoalAlertEnabled(false);
      return;
    }
    setNewGoalAlertEnabled(enabled);
  };

  const toggleHabitAlert = async (habitId, enabled) => {
    if (enabled && !(await ensureNotificationPermission())) return;
    setHabits((prev) => prev.map((habit) => habit.id === habitId
      ? { ...habit, alertEnabled: enabled }
      : habit));
  };

  const updateHabitAlertTime = (habitId, alertTime) => {
    setHabits((prev) => prev.map((habit) => habit.id === habitId
      ? { ...habit, alertTime }
      : habit));
  };

  const toggleGoalAlert = async (goalId, enabled) => {
    if (enabled && !(await ensureNotificationPermission())) return;
    setGoals((prev) => prev.map((goal) => goal.id === goalId
      ? { ...goal, alertEnabled: enabled }
      : goal));
  };

  const updateGoalAlertTime = (goalId, alertTime) => {
    setGoals((prev) => prev.map((goal) => goal.id === goalId
      ? { ...goal, alertTime }
      : goal));
  };

  const updateReminderSchedule = (reminderId, field, value) => {
    setReminders((prev) => prev.map((reminder) => reminder.id === reminderId
      ? { ...reminder, [field]: value }
      : reminder));
  };

  const toggleReminderAlert = async (reminderId, enabled) => {
    if (enabled && !(await ensureNotificationPermission())) return;
    setReminders((prev) => prev.map((reminder) => reminder.id === reminderId
      ? { ...reminder, alertEnabled: enabled }
      : reminder));
  };

  const toggleHabitDate = (habitId, dateKey) => {
    setHabits((prev) => prev.map((habit) => {
      if (habit.id !== habitId || !isHabitPlannedOnDate(habit, dateKey)) return habit;
      const checkDates = { ...habit.checkDates };
      checkDates[dateKey] = !checkDates[dateKey];
      if (!checkDates[dateKey]) delete checkDates[dateKey];
      return { ...habit, checkDates };
    }));
  };

  const toggleHabitDailyMarker = (habitId) => {
    setHabits((prev) => prev.map((habit) => {
      if (habit.id !== habitId || !isHabitPlannedOnDate(habit, selectedDate)) return habit;
      const dateKey = selectedDate;
      const nextState = { ...habit.checkDates };
      nextState[dateKey] = !nextState[dateKey];
      if (!nextState[dateKey]) delete nextState[dateKey];
      return { ...habit, checkDates: nextState };
    }));
  };

  const addHabit = (event) => {
    event.preventDefault();
    if (!newHabitName.trim() || newHabitWeekdays.length === 0) return;

    const createdAt = getIsoDate(new Date());
    const newHabit = {
      id: Date.now(),
      name: newHabitName.trim(),
      category: newHabitCategory,
      createdAt,
      weekdays: [...newHabitWeekdays],
      scheduleChanges: [],
      pausePeriods: [],
      archived: false,
      archivedAt: null,
      starred: false,
      alertEnabled: newHabitAlertEnabled,
      alertTime: newHabitAlertTime,
      checkDates: {},
    };

    setHabits((prev) => [...prev, newHabit]);
    setNewHabitName('');
    setNewHabitCategory('Habit');
    setNewHabitWeekdays([...allWeekdays]);
    setNewHabitAlertEnabled(false);
    setNewHabitAlertTime('08:00');
  };

  const toggleNewHabitWeekday = (day) => {
    setNewHabitWeekdays((current) => current.includes(day)
      ? current.filter((item) => item !== day)
      : [...current, day]);
  };

  const toggleHabitWeekday = (habitId, day) => {
    setHabits((prev) => prev.map((habit) => {
      if (habit.id !== habitId) return habit;
      const effectiveFrom = getIsoDate(new Date());
      const currentWeekdays = getHabitWeekdays(habit, effectiveFrom);
      const nextWeekdays = currentWeekdays.includes(day)
        ? currentWeekdays.filter((item) => item !== day)
        : [...currentWeekdays, day];
      if (nextWeekdays.length === 0) return habit;

      return {
        ...habit,
        weekdays: [...nextWeekdays],
        scheduleChanges: [
          ...(Array.isArray(habit.scheduleChanges) ? habit.scheduleChanges : []),
          { effectiveFrom, weekdays: [...nextWeekdays] },
        ],
      };
    }));
  };

  const toggleHabitPause = (habitId) => {
    setHabits((prev) => prev.map((habit) => {
      if (habit.id !== habitId) return habit;
      const periods = Array.isArray(habit.pausePeriods) ? habit.pausePeriods : [];
      const openIndex = periods.findIndex((period) => !period.endDate);
      if (openIndex >= 0) {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const nextPeriods = periods.map((period, index) => index === openIndex
          ? { ...period, endDate: getIsoDate(yesterday) }
          : period);
        return { ...habit, pausePeriods: nextPeriods };
      }
      return {
        ...habit,
        pausePeriods: [...periods, { startDate: getIsoDate(new Date()), endDate: null }],
      };
    }));
  };

  const archiveHabit = (id) => {
    setHabitToRemove(habits.find((item) => item.id === id) || null);
  };

  const moveToRecentlyDeleted = (id) => {
    cancelAlert('habit', id).catch(() => {});
    setHabits((prev) => prev.map((item) => item.id === id
      ? { ...item, archived: true, archivedAt: getIsoDate(new Date()), deletedAt: getIsoDate(new Date()), starred: false }
      : item));
    setHabitToRemove(null);
  };

  const deleteForever = (id) => {
    cancelAlert('habit', id).catch(() => {});
    setHabits((prev) => prev.filter((item) => item.id !== id));
    setHabitToRemove(null);
  };

  const emptyTrash = async () => {
    if (!(await confirmDialog({ title: 'Empty Trash?', message: 'Everything in Trash is deleted for good. This cannot be undone.', action: 'Empty Trash' }))) return;
    const trashed = habits.filter((habit) => habit.archived);
    trashed.forEach((habit) => cancelAlert('habit', habit.id).catch(() => {}));
    setHabits((prev) => prev.filter((habit) => !habit.archived));
  };

  const restoreHabit = (id) => {
    setHabits((prev) => prev.map((item) => item.id === id
      ? { ...item, archived: false, archivedAt: null, deletedAt: null }
      : item));
  };

  const saveDailyNote = () => {
    const note = currentNoteText.trim();
    if (!selectedDate) return;
    setDailyNotes((prev) => {
      const next = { ...prev };
      if (note) next[selectedDate] = note;
      else delete next[selectedDate];
      return next;
    });
    if (!note) setCurrentNoteText('');
  };

  const deleteNote = async (dateStr) => {
    if (!(await confirmDialog({ title: 'Delete note?', message: `Your note for ${dateStr} will be removed.`, action: 'Delete' }))) return;
    setDailyNotes((prev) => {
      const next = { ...prev };
      delete next[dateStr];
      return next;
    });

    if (selectedDate === dateStr) {
      setCurrentNoteText('');
    }
  };

  const addGoal = (event) => {
    event.preventDefault();
    if (!newGoalTitle.trim()) return;

    const startDate = getIsoDate(new Date());
    if (newGoalDate && newGoalDate < startDate) return;
    const newGoal = {
      id: Date.now(),
      title: newGoalTitle.trim(),
      startDate,
      createdAt: startDate,
      targetDate: newGoalDate || getIsoDate(new Date(Date.now() + 7 * 86400000)),
      progress: 0,
      completed: false,
      starred: false,
      alertEnabled: newGoalAlertEnabled,
      alertTime: newGoalAlertTime,
      dailyTrack: {},
    };

    setGoals((prev) => [...prev, newGoal]);
    setNewGoalTitle('');
    setNewGoalDate('');
    setNewGoalAlertEnabled(false);
    setNewGoalAlertTime('08:00');
  };

  const toggleGoalCompletion = (id) => {
    setGoals((prev) => prev.map((goal) => {
      if (goal.id !== id) return goal;
      if (isGoalCompleted(goal)) {
        cancelAlert('goal', goal.id).catch(() => {});
        return { ...goal, completed: false, dailyTrack: {} };
      }
      return {
        ...goal,
        completed: true,
        dailyTrack: { ...goal.dailyTrack, [selectedDate]: true },
      };
    }));
  };

  const toggleGoalDailyMarker = (goalId) => {
    setGoals((prev) => prev.map((goal) => {
      if (goal.id !== goalId) return goal;
      const dailyTrack = { ...goal.dailyTrack };
      if (dailyTrack[selectedDate]) delete dailyTrack[selectedDate];
      else dailyTrack[selectedDate] = true;
      const updated = { ...goal, dailyTrack, completed: false };
      return updated;
    }));
  };

  const deleteGoal = async (id) => {
    cancelAlert('goal', id).catch(() => {});
    const goal = goals.find((item) => item.id === id);
    if (!(await confirmDialog({ title: 'Delete goal?', message: `“${goal?.title || 'This goal'}” will be deleted for good.`, action: 'Delete' }))) return;
    setGoals((prev) => prev.filter((item) => item.id !== id));
  };

  const addReminder = (event) => {
    event.preventDefault();
    if (!newReminderTitle.trim() || !newReminderDate || !newReminderTime) return;

    const newReminder = {
      id: Date.now(),
      title: newReminderTitle.trim(),
      date: newReminderDate,
      time: newReminderTime,
      done: false,
      alertEnabled: newReminderAlertEnabled,
    };

    setReminders((prev) => [...prev, newReminder]);
    setNewReminderTitle('');
    setNewReminderDate(getIsoDate(new Date()));
    setNewReminderTime('08:00');
    setNewReminderAlertEnabled(false);
  };

  const toggleReminder = (id) => {
    setReminders((prev) => prev.map((reminder) => {
      if (reminder.id !== id) return reminder;
      const done = !reminder.done;
      if (done) cancelAlert('reminder', id).catch(() => {});
      else if (reminder.alertEnabled) scheduleReminderAlert({ ...reminder, done: false }).catch(() => {});
      return { ...reminder, done };
    }));
  };

  const deleteReminder = async (id) => {
    cancelAlert('reminder', id).catch(() => {});
    const reminder = reminders.find((item) => item.id === id);
    if (!(await confirmDialog({ title: 'Delete reminder?', message: `“${reminder?.title || 'This reminder'}” will be deleted for good.`, action: 'Delete' }))) return;
    setReminders((prev) => prev.filter((item) => item.id !== id));
  };

  const selectedWeekDates = getWeekDates(selectedWeekStart);

  const previousWeekStartDate = new Date(getWeekStart(new Date()));
  previousWeekStartDate.setDate(previousWeekStartDate.getDate() - 7);
  const previousWeekStart = getIsoDate(previousWeekStartDate);
  const previousWeekDates = getWeekDates(previousWeekStart);
  const weeklyCutHabits = habits.filter((habit) => {
    if (habit.archived) return false;
    const planned = previousWeekDates.filter((dateKey) => isHabitPlannedOnDate(habit, dateKey)).length;
    const checked = previousWeekDates.filter((dateKey) =>
      isHabitPlannedOnDate(habit, dateKey) && Boolean(habit.checkDates?.[dateKey])
    ).length;
    return planned > 0 && checked / planned < 0.5;
  });
  const weeklyCutOpen = weeklyCutState.lastReviewedWeek !== previousWeekStart && weeklyCutHabits.length > 0;

  const recordWeeklyCutAction = (habitId, action) => {
    setWeeklyCutState((current) => {
      const decisions = { ...current.decisions };
      decisions[habitId] = { action, reviewedAt: new Date().toISOString() };
      return { ...current, decisions };
    });
  };

  const keepWeeklyCutHabit = (habitId) => {
    recordWeeklyCutAction(habitId, 'keep');
  };

  const shrinkWeeklyCutHabit = (habitId) => {
    setHabits((prev) => prev.map((habit) => {
      if (habit.id !== habitId) return habit;
      const effectiveFrom = getIsoDate(new Date());
      const current = getHabitWeekdays(habit, effectiveFrom);
      const preferred = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const nextWeekdays = preferred.filter((day) => current.includes(day)).slice(0, Math.max(1, Math.ceil(current.length / 2)));
      if (nextWeekdays.length === 0) return habit;
      return {
        ...habit,
        weekdays: nextWeekdays,
        scheduleChanges: [
          ...(Array.isArray(habit.scheduleChanges) ? habit.scheduleChanges : []),
          { effectiveFrom, weekdays: nextWeekdays, reason: 'weekly-cut-shrink' },
        ],
      };
    }));
    recordWeeklyCutAction(habitId, 'shrink');
  };

  const pauseWeeklyCutHabit = (habitId) => {
    setHabits((prev) => prev.map((habit) => habit.id === habitId
      ? { ...habit, pausePeriods: [...(habit.pausePeriods || []), { startDate: getIsoDate(new Date()), endDate: null }] }
      : habit));
    recordWeeklyCutAction(habitId, 'pause');
  };

  const cutWeeklyCutHabit = (habitId) => {
    setHabits((prev) => prev.map((habit) => habit.id === habitId
      ? { ...habit, archived: true, archivedAt: getIsoDate(new Date()), starred: false }
      : habit));
    recordWeeklyCutAction(habitId, 'cut');
  };

  const skipWeeklyCut = () => {
    setWeeklyCutState((current) => ({ ...current, lastReviewedWeek: previousWeekStart }));
  };

  useEffect(() => {
    if (!weeklyCutOpen) return;
    const decisions = weeklyCutState.decisions || {};
    const allReviewed = weeklyCutHabits.every((habit) => decisions[habit.id]);
    if (allReviewed) {
      setWeeklyCutState((current) => ({ ...current, lastReviewedWeek: previousWeekStart }));
    }
  }, [weeklyCutOpen, weeklyCutHabits, weeklyCutState.decisions, previousWeekStart]);
  const totalPossibleChecks = habits.reduce((total, habit) =>
    total + selectedWeekDates.filter((dateKey) => isHabitPlannedOnDate(habit, dateKey)).length,
  0);
  const totalChecked = habits.reduce((total, habit) =>
    total + selectedWeekDates
      .filter((dateKey) => isHabitPlannedOnDate(habit, dateKey) && Boolean(habit.checkDates?.[dateKey]))
      .length,
  0);
  const weeklyCompletionRate = totalPossibleChecks > 0 ? Math.round((totalChecked / totalPossibleChecks) * 100) : 0;

  const noteDates = Object.keys(dailyNotes).sort((a, b) => new Date(b) - new Date(a));

  const progressBars = daysOfWeek.map((day, index) => {
    const dateKey = selectedWeekDates[index];
    const plannedHabits = habits.filter((habit) => isHabitPlannedOnDate(habit, dateKey));
    const count = plannedHabits.filter((habit) => Boolean(habit.checkDates?.[dateKey])).length;
    return {
      day,
      dateKey,
      height: plannedHabits.length > 0 ? (count / plannedHabits.length) * 100 : 0,
    };
  });

  const selectedDateNote = dailyNotes[selectedDate]?.trim();
  const selectedWeekday = getDayKey(selectedDate);

  const shiftSelectedDate = (offset) => {
    const newDate = new Date(`${selectedDate}T00:00:00`);
    newDate.setDate(newDate.getDate() + offset);
    const nextDate = getIsoDate(newDate);
    setSelectedDate(nextDate);
    setSelectedWeekStart(getIsoDate(getWeekStart(newDate)));
  };

  const shiftSelectedWeek = (offset) => {
    const newWeekStart = new Date(`${selectedWeekStart}T00:00:00`);
    newWeekStart.setDate(newWeekStart.getDate() + (offset * 7));
    setSelectedWeekStart(getIsoDate(newWeekStart));
  };

  const selectDate = (dateStr) => {
    if (!dateStr) return;
    setSelectedDate(dateStr);
    setSelectedWeekStart(getIsoDate(getWeekStart(new Date(`${dateStr}T00:00:00`))));
  };

  const exportAppData = async () => {
    const payload = {
      app: 'Crysta',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        habits,
        dailyNotes,
        goals,
        reminders,
        theme: darkMode ? 'dark' : 'light',
        weeklyCut: weeklyCutState,
      },
    };

    const text = JSON.stringify(payload, null, 2);

    try {
      setSavedBackup(await saveBackup(text, getIsoDate(new Date())));
    } catch {
      notify('The backup could not be saved. Check free storage and try again.');
    }
  };

  const importAppData = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      if (file.size > 5 * 1024 * 1024) {
        notify('The selected file is too large. Choose a Crysta JSON backup smaller than 5 MB.');
        return;
      }

      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!validateImportData(parsed)) {
        notify('This is not a valid Crysta backup file. No data was changed.');
        return;
      }

      if (!(await confirmDialog({ title: 'Restore this backup?', message: 'It replaces all the data on this device.', action: 'Restore' }))) return;

      const imported = parsed.data;
      ['tracker_habits', 'tracker_notes', 'tracker_goals', 'tracker_reminders', 'tracker_theme', 'tracker_weekly_cut'].forEach((key) => {
        blockedStorageKeysRef.current.delete(key);
      });

      setHabits(imported.habits.map((habit) => {
        const legacyDays = habit.days && typeof habit.days === 'object' && !Array.isArray(habit.days)
          ? habit.days
          : {};
        const checkDates = habit.checkDates && typeof habit.checkDates === 'object' && !Array.isArray(habit.checkDates)
          ? habit.checkDates
          : {};
        const weekdays = Array.isArray(habit.weekdays) && habit.weekdays.length > 0
          ? habit.weekdays.filter((day) => daysOfWeek.includes(day))
          : Object.keys(legacyDays).length > 0
            ? daysOfWeek.filter((day) => Boolean(legacyDays[day]))
            : [...allWeekdays];

        return {
          ...habit,
          createdAt: typeof habit.createdAt === 'string' ? habit.createdAt : (Object.keys(checkDates).sort()[0] || getIsoDate(new Date())),
          weekdays: weekdays.length > 0 ? weekdays : [...allWeekdays],
          scheduleChanges: Array.isArray(habit.scheduleChanges) ? habit.scheduleChanges : [],
          pausePeriods: Array.isArray(habit.pausePeriods) ? habit.pausePeriods : [],
          checkDates,
        };
      }));
      setDailyNotes(imported.dailyNotes);
      setGoals(imported.goals);
      setReminders(imported.reminders);
      if (imported.theme) setDarkMode(imported.theme === 'dark');
      if (imported.weeklyCut && typeof imported.weeklyCut === 'object' && !Array.isArray(imported.weeklyCut)) {
        setWeeklyCutState(imported.weeklyCut);
      }
      setActiveTab('dashboard');
      notify('Backup restored.');
    } catch {
      notify('The selected file could not be read or contains invalid JSON. No data was changed.');
    }
  };

  const openImportPicker = () => importFileRef.current?.click();

  const completedGoalCount = goals.filter(isGoalCompleted).length;

  const starredHabitCount = habits.filter((habit) => habit.starred && !habit.archived).length;
  const starredGoalCount = goals.filter((goal) => goal.starred).length;

  const toggleStarHabit = (habitId) => {
    setHabits((prev) => prev.map((habit) => {
      if (habit.id !== habitId) return habit;
      if (!habit.starred && prev.filter((item) => item.starred && !item.archived).length + starredGoalCount >= 3) {
        notify('Clear View can feature up to 3 habits and goals. Remove a star first.');
        return habit;
      }
      return { ...habit, starred: !habit.starred };
    }));
  };

  const toggleStarGoal = (goalId) => {
    setGoals((prev) => prev.map((goal) => {
      if (goal.id !== goalId) return goal;
      const combinedStars = prev.filter((item) => item.starred).length + starredHabitCount;
      if (!goal.starred && combinedStars >= 3) {
        notify('Clear View can feature up to 3 habits and goals. Remove a star first.');
        return goal;
      }
      return { ...goal, starred: !goal.starred };
    }));
  };

  const activeAnalysisHabits = habits.filter((habit) => !habit.archived);
  const monthHabitStats = activeAnalysisHabits
    .map((habit) => ({ habit, ...getHabitMonthStats(habit, analysisMonth) }))
    .filter((item) => item.planned > 0);
  const monthPlanned = monthHabitStats.reduce((total, item) => total + item.planned, 0);
  const monthChecked = monthHabitStats.reduce((total, item) => total + item.checked, 0);
  const monthlyCompletionRate = monthPlanned > 0 ? Math.round((monthChecked / monthPlanned) * 100) : 0;
  const bestMonthHabit = [...monthHabitStats].sort((a, b) => b.rate - a.rate)[0] || null;
  const attentionMonthHabit = [...monthHabitStats].sort((a, b) => a.rate - b.rate)[0] || null;
  const previousAnalysisMonth = new Date(analysisMonth.getFullYear(), analysisMonth.getMonth() - 1, 1);
  const previousMonthStats = activeAnalysisHabits.map((habit) => getHabitMonthStats(habit, previousAnalysisMonth));
  const previousMonthPlanned = previousMonthStats.reduce((total, item) => total + item.planned, 0);
  const previousMonthChecked = previousMonthStats.reduce((total, item) => total + item.checked, 0);
  const previousMonthlyCompletionRate = previousMonthPlanned > 0
    ? Math.round((previousMonthChecked / previousMonthPlanned) * 100)
    : 0;
  const monthlyComparison = monthlyCompletionRate - previousMonthlyCompletionRate;

  const graphDateKeys = analysisPeriod === 'week'
    ? selectedWeekDates
    : (() => {
        const monthStart = new Date(analysisMonth.getFullYear(), analysisMonth.getMonth(), 1);
        const monthEnd = new Date(analysisMonth.getFullYear(), analysisMonth.getMonth() + 1, 0);
        const today = new Date();
        const end = monthStart.getFullYear() === today.getFullYear() && monthStart.getMonth() === today.getMonth()
          ? today
          : monthEnd;
        return getDateRange(getIsoDate(monthStart), getIsoDate(end));
      })();

  const graphHabitStats = calculateHabitPeriodStats(habits.filter((habit) => !habit.archived), graphDateKeys);
  const graphGoalStats = calculateGoalPeriodStats(goals, graphDateKeys);
  const graphCombinedStats = calculateCombinedPeriodStats(habits.filter((habit) => !habit.archived), goals, graphDateKeys);

  const graphChunks = [];
  for (let index = 0; index < graphDateKeys.length; index += (analysisPeriod === 'week' ? 1 : 7)) {
    graphChunks.push(graphDateKeys.slice(index, index + (analysisPeriod === 'week' ? 1 : 7)));
  }

  const graphData = {
    Habits: graphChunks.map((dates) => ({
      label: analysisPeriod === 'week' ? getDayKey(dates[0]) : `${new Date(`${dates[0]}T00:00:00`).getDate()}`,
      ...calculateHabitPeriodStats(habits.filter((habit) => !habit.archived), dates),
    })),
    Goals: graphChunks.map((dates) => ({
      label: analysisPeriod === 'week' ? getDayKey(dates[0]) : `${new Date(`${dates[0]}T00:00:00`).getDate()}`,
      ...calculateGoalPeriodStats(goals, dates),
    })),
    Combined: graphChunks.map((dates) => ({
      label: analysisPeriod === 'week' ? getDayKey(dates[0]) : `${new Date(`${dates[0]}T00:00:00`).getDate()}`,
      ...calculateCombinedPeriodStats(habits.filter((habit) => !habit.archived), goals, dates),
    })),
  };

  const yearStart = new Date(wrapYear, 0, 1);
  const yearEnd = wrapYear === new Date().getFullYear()
    ? new Date()
    : new Date(wrapYear, 11, 31);
  const yearDates = getDateRange(getIsoDate(yearStart), getIsoDate(yearEnd));

  const yearHabitStats = habits
    .filter((habit) => !habit.archived)
    .map((habit) => {
      const plannedDates = yearDates.filter((dateKey) => isHabitPlannedOnDate(habit, dateKey));
      const checkedDates = plannedDates.filter((dateKey) => Boolean(habit.checkDates?.[dateKey]));
      return {
        habit,
        planned: plannedDates.length,
        checked: checkedDates.length,
        rate: plannedDates.length > 0 ? Math.round((checkedDates.length / plannedDates.length) * 100) : 0,
      };
    })
    .filter((item) => item.planned > 0);

  const totalCheckIns = yearHabitStats.reduce((total, item) => total + item.checked, 0);
  const yearMostConsistent = [...yearHabitStats].sort((a, b) => b.rate - a.rate)[0] || null;

  const yearMonthStats = Array.from({ length: 12 }, (_, monthIndex) => {
    const month = new Date(wrapYear, monthIndex, 1);
    if (month > yearEnd) return { monthIndex, name: month.toLocaleDateString('en-US', { month: 'long' }), planned: 0, checked: 0, rate: 0 };

    let planned = 0;
    let checked = 0;
    habits.filter((habit) => !habit.archived).forEach((habit) => {
      const start = monthIndex === yearStart.getMonth() && wrapYear === yearStart.getFullYear()
        ? getIsoDate(yearStart)
        : getIsoDate(month);
      const end = monthIndex === yearEnd.getMonth() && wrapYear === yearEnd.getFullYear()
        ? getIsoDate(yearEnd)
        : getIsoDate(new Date(wrapYear, monthIndex + 1, 0));
      if (start > end) return;
      getDateRange(start, end).forEach((dateKey) => {
        if (!isHabitPlannedOnDate(habit, dateKey)) return;
        planned += 1;
        if (habit.checkDates?.[dateKey]) checked += 1;
      });
    });

    return {
      monthIndex,
      name: month.toLocaleDateString('en-US', { month: 'long' }),
      planned,
      checked,
      rate: planned > 0 ? Math.round((checked / planned) * 100) : 0,
    };
  }).filter((item) => item.planned > 0);

  const bestYearMonth = [...yearMonthStats].sort((a, b) => b.rate - a.rate)[0] || null;

  const yearGoalsCompleted = goals.filter((goal) => {
    const completionDates = Object.entries(goal.dailyTrack || {})
      .filter(([, completed]) => Boolean(completed))
      .map(([dateKey]) => dateKey)
      .filter((dateKey) => dateKey.startsWith(String(wrapYear)));
    if (completionDates.length > 0) return true;
    return isGoalCompleted(goal) && (
      (typeof goal.targetDate === 'string' && goal.targetDate.startsWith(String(wrapYear))) ||
      (typeof goal.startDate === 'string' && goal.startDate.startsWith(String(wrapYear)))
    );
  }).length;

  const wrapCards = [
    {
      label: 'Total check-ins',
      value: totalCheckIns.toString(),
      detail: totalCheckIns > 0 ? `Check-ins recorded in ${wrapYear}.` : 'Your first check-in will start the story.',
    },
    {
      label: 'Most consistent habit',
      value: yearMostConsistent?.habit.name || 'No results yet',
      detail: yearMostConsistent ? `${yearMostConsistent.rate}% across ${yearMostConsistent.planned} planned days.` : 'Add a habit and schedule a few planned days.',
    },
    {
      label: 'Best month',
      value: bestYearMonth?.name || 'No results yet',
      detail: bestYearMonth ? `${bestYearMonth.rate}% completion in ${bestYearMonth.name}.` : 'Months will appear as you build history.',
    },
    {
      label: 'Goals completed',
      value: yearGoalsCompleted.toString(),
      detail: yearGoalsCompleted > 0 ? `Goals reached in ${wrapYear}.` : 'There is no rush. One clear goal is enough.',
    },
  ];

  const blobToBase64 = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

  const downloadWrapImage = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const shareYearWrap = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const context = canvas.getContext('2d');
    if (!context) return;

    context.fillStyle = '#e4eaf4';
    context.fillRect(0, 0, 1080, 1080);
    context.fillStyle = '#ffffff';
    context.roundRect(70, 70, 940, 940, 36);
    context.fill();

    context.fillStyle = '#1d5fbf';
    context.font = '700 34px Segoe UI, sans-serif';
    context.fillText(`CRYSTA  •  ${wrapYear}`, 120, 150);

    const card = wrapCards[wrapCardIndex];
    context.fillStyle = '#0f1a2e';
    context.font = '700 58px Segoe UI, sans-serif';
    context.fillText(card.label, 120, 300);

    context.font = '700 92px Segoe UI, sans-serif';
    const value = card.value.length > 24 ? `${card.value.slice(0, 21)}...` : card.value;
    context.fillText(value, 120, 430);

    context.fillStyle = '#4a5a75';
    context.font = '40px Segoe UI, sans-serif';
    context.fillText(card.detail.length > 46 ? `${card.detail.slice(0, 43)}...` : card.detail, 120, 520);

    context.fillStyle = '#c5d0e3';
    context.fillRect(120, 760, 840, 12);
    context.fillStyle = '#1d5fbf';
    context.fillRect(120, 760, 840 * ((wrapCardIndex + 1) / wrapCards.length), 12);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const filename = `crysta-year-wrap-${wrapYear}-${wrapCardIndex + 1}.png`;
      if (isNativeApp()) {
        try {
          const base64 = await blobToBase64(blob);
          const result = await Filesystem.writeFile({
            path: filename,
            data: base64,
            directory: Directory.Cache,
          });
          await Share.share({
            title: `Crysta ${wrapYear}`,
            text: card.detail,
            url: result.uri,
            dialogTitle: 'Share Crysta image',
          });
        } catch {
          notify('The image could not be shared.');
        }
        return;
      }

      const file = new File([blob], filename, { type: 'image/png' });
      if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        try {
          await navigator.share({ title: `Crysta ${wrapYear}`, files: [file] });
          return;
        } catch (error) {
          if (error?.name === 'AbortError') return;
        }
      }
      downloadWrapImage(blob, filename);
    }, 'image/png');
  };

  const dailyTrackerItems = [
    ...habits.filter((habit) => !habit.archived && isHabitPlannedOnDate(habit, selectedDate)).map((habit) => ({
      id: `habit-${habit.id}`,
      type: 'habit',
      label: habit.name,
      checked: isHabitPlannedOnDate(habit, selectedDate) && Boolean(habit?.checkDates?.[selectedDate]),
      onToggle: () => toggleHabitDailyMarker(habit.id),
      category: habit.category,
      starred: Boolean(habit.starred),
    })),
    ...goals
      .filter((goal) => isDateInRange(selectedDate, goal.startDate, goal.targetDate))
      .map((goal) => ({
        id: `goal-${goal.id}`,
        type: 'goal',
        label: goal.title,
        checked: isGoalCompleted(goal) || Boolean(goal?.dailyTrack?.[selectedDate]),
        onToggle: () => toggleGoalDailyMarker(goal.id),
        category: 'Goal',
        starred: Boolean(goal.starred),
      })),
  ];

  const dailyProgress = Math.round(
    (dailyTrackerItems.filter((item) => item.checked).length / Math.max(dailyTrackerItems.length, 1)) * 100
  );

  const dailyEncouragement = dailyProgress >= 100
    ? 'A clear moment, fully yours.'
    : dailyProgress >= 75
      ? 'A steady rhythm is taking shape.'
      : dailyProgress >= 50
        ? 'You are building momentum, gently.'
        : dailyProgress > 0
          ? 'One small step is already enough.'
          : 'Nothing to prove. A fresh moment is here.';

  useEffect(() => {
    if (dailyProgress < 100 || dailyTrackerItems.length === 0) {
      setCrystalCelebrating(false);
      return;
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    setCrystalCelebrating(true);
    const timer = window.setTimeout(() => setCrystalCelebrating(false), 900);
    return () => window.clearTimeout(timer);
  }, [dailyProgress, selectedDate]);

  const yearWrapVisible = isYearWrapVisible(wrapLocalDate);

  const snapYearWrapToIndex = (index) => {
    const track = wrapTrackRef.current;
    if (!track) return;
    const cards = track.querySelectorAll('.year-wrap-card');
    const card = cards[index];
    if (!card) return;
    track.scrollTo({ left: card.offsetLeft - track.offsetLeft, behavior: 'smooth' });
    setWrapCardIndex(index);
  };

  const clearViewItems = [
    ...dailyTrackerItems.filter((item) => item.starred),
    ...dailyTrackerItems.filter((item) => !item.starred),
  ];

  return (
    <div className={darkMode ? 'app-shell dark' : 'app-shell light'} data-tab={activeTab}>
      <div className="page-glow" />

      <header className="topbar">
        <div className="brand-wrap">
          <div className="brand-mark">
            <CrystalIcon className="brand-icon" />
          </div>
          <div className="brand-copy">
            <h1>Crysta</h1>
            <p>cutting through daily noise so your routine feels crystal clear.</p>
          </div>
        </div>

        <div className="header-actions">
          <nav className="tab-nav" aria-label="Main navigation">
            {[
              { id: 'dashboard', label: 'Dashboard', icon: BarChart2 },
              { id: 'weekly', label: 'Weekly Grid', icon: CheckCircle2 },
              { id: 'monthly', label: 'Calendar', icon: CalendarIcon },
              { id: 'habits', label: 'Habits', icon: Plus },
              { id: 'reminders', label: 'Reminders', icon: Bell },
              { id: 'analysis', label: 'Analysis', icon: TrendingUp },
              { id: 'goals', label: 'Goals', icon: Award },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={isActive ? 'nav-pill active' : 'nav-pill'}
                >
                  <Icon className="nav-icon" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="desktop-more-wrap">
            <button
              type="button"
              className="desktop-more-button"
              onClick={() => setDesktopMoreOpen((open) => !open)}
              aria-expanded={desktopMoreOpen}
            >
              <Ellipsis className="nav-icon" />
              <span>More</span>
            </button>
            {desktopMoreOpen && (
              <div className="desktop-more-menu" role="menu" aria-label="More options">
                {[
                  { label: 'Trash', icon: Trash2, run: () => setActiveTab('trash') },
                  { label: 'Save backup', icon: Download, run: exportAppData },
                  { label: 'Restore backup', icon: Upload, run: openImportPicker },
                  { label: soundOn ? 'App sounds: on' : 'App sounds: off', icon: soundOn ? Volume2 : VolumeX, run: toggleSound },
                  { label: 'Help & support', icon: LifeBuoy, run: () => setActiveTab('help') },
                  { label: 'Privacy', icon: FileText, run: () => setActiveTab('privacy') },
                ].map(({ label, icon: Icon, run }) => (
                  <button key={label} type="button" role="menuitem" onClick={() => { run(); setDesktopMoreOpen(false); }}>
                    <Icon className="nav-icon" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <input
            ref={importFileRef}
            type="file"
            accept="application/json,.json,text/plain,.txt"
            onChange={importAppData}
            className="hidden-file-input"
            aria-label="Restore a Crysta backup"
          />

          <button
            type="button"
            className="top-more"
            aria-label="More pages"
            aria-expanded={mobileMoreOpen}
            onClick={() => setMobileMoreOpen((open) => !open)}
          >
            <Ellipsis className="theme-icon" />
          </button>
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setDarkMode(!darkMode)}
            aria-label="Toggle theme"
          >
            {darkMode ? <Sun className="theme-icon" /> : <Moon className="theme-icon" />}
          </button>
        </div>
      </header>

      <main className="main-content">
        {activeTab === 'dashboard' && (
          <section className="dashboard-panel">
            <p className="eyebrow">Crysta</p>
            <h2 className="hero-title">Daily tracker</h2>

            <div className="date-picker-row">
              <div className="date-picker-left">
                <label className="date-label">Selected date</label>
                <div className="selected-date-meta">
                  <span className="selected-weekday">{selectedWeekday}</span>
                  <span className="selected-date-text">{formatPrettyDate(selectedDate)}</span>
                </div>
              </div>

              <div className="date-navigation">
                <button type="button" className="date-nav-button" onClick={() => shiftSelectedDate(-1)} aria-label="Previous day">
                  ← Prev
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => selectDate(e.target.value)}
                  className="date-input"
                />
                <button type="button" className="date-nav-button" onClick={() => shiftSelectedDate(1)} aria-label="Next day">
                  Next →
                </button>
              </div>
            </div>

            <div className="today-progress-layout">
              <div className="stat-grid small-grid">
                <div className="metric-card">
                  <span>Daily progress</span>
                  <strong>{dailyProgress}%</strong>
                  <div className="day-bar"><i style={{ width: `${dailyProgress}%` }} /></div>
                  <p>{dailyEncouragement}</p>
                </div>
                <div className="metric-card">
                  <span>Open reminders</span>
                  <strong>{reminders.filter((reminder) => !reminder.done).length}</strong>
                </div>
                <div className="metric-card">
                  <span>Goals complete</span>
                  <strong>{completedGoalCount}</strong>
                </div>
              </div>
            </div>

            <div className="panel-box full-width-panel">
              <div className="panel-head">
                <h3>Daily checklist</h3>
                <span>{selectedDate}</span>
              </div>

              {dailyTrackerItems.length === 0 ? (
                <div className="empty-state-panel">
                  <p className="empty-copy">Nothing to track yet. Add a habit or goal to start your daily checklist.</p>
                  <button type="button" className="goal-button" onClick={() => setActiveTab('habits')}>
                    <Plus className="goal-icon" />
                    <span>Add Habit</span>
                  </button>
                </div>
              ) : (
                clearViewItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={item.checked ? 'marker-row active' : 'marker-row'}
                    onClick={item.onToggle}
                  >
                    <div className="marker-copy">
                      <span className="marker-label">{item.label}</span>
                      <small>{item.category}</small>
                    </div>
                    <span className="marker-state">
                      {item.checked ? <CheckCircle2 className="marker-icon" /> : <span className="marker-dot" />}
                    </span>
                  </button>
                ))
              )}

              {weeklyCutOpen && (
                <div className="weekly-cut-panel">
                  <div className="panel-head compact">
                    <div>
                      <h3>Weekly Cut</h3>
                      <p>A quick reset for the week behind you. No judgment.</p>
                    </div>
                  </div>
                  {weeklyCutHabits.map((habit) => {
                    const stats = (() => {
                      const planned = previousWeekDates.filter((dateKey) => isHabitPlannedOnDate(habit, dateKey)).length;
                      const checked = previousWeekDates.filter((dateKey) =>
                        isHabitPlannedOnDate(habit, dateKey) && Boolean(habit.checkDates?.[dateKey])
                      ).length;
                      return { planned, checked };
                    })();
                    return (
                      <div key={habit.id} className="weekly-cut-item">
                        <div>
                          <strong>{habit.name}</strong>
                          <span>{stats.checked} of {stats.planned} planned days</span>
                        </div>
                        <div className="weekly-cut-actions">
                          <button type="button" className="goal-toggle" onClick={() => keepWeeklyCutHabit(habit.id)}>Keep</button>
                          <button type="button" className="goal-toggle" onClick={() => shrinkWeeklyCutHabit(habit.id)}>Shrink</button>
                          <button type="button" className="goal-toggle" onClick={() => pauseWeeklyCutHabit(habit.id)}>Pause</button>
                          <button type="button" className="goal-toggle cut-action" onClick={() => cutWeeklyCutHabit(habit.id)}>Cut</button>
                        </div>
                      </div>
                    );
                  })}
                  <button type="button" className="data-action-button" onClick={skipWeeklyCut}>Skip for this week</button>
                </div>
              )}

              {selectedDateNote && (
                <div className="note-reminder-card">
                  <div className="panel-head compact">
                    <h3>Note for this date</h3>
                    <span>{selectedDate}</span>
                  </div>
                  <p>{selectedDateNote}</p>
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === 'weekly' && (
          <div className="content-panel">
            <div className="section-header">
              <div>
                <h2>Monday to Sunday Weekly Tracker</h2>
                <p>{formatWeekRange(selectedWeekDates)}</p>
              </div>
              <div className="week-navigation">
                <button type="button" className="date-nav-button" onClick={() => shiftSelectedWeek(-1)}>← Previous week</button>
                <button type="button" className="date-nav-button" onClick={() => setSelectedWeekStart(getIsoDate(getWeekStart(new Date())))}>This week</button>
                <button type="button" className="date-nav-button" onClick={() => shiftSelectedWeek(1)}>Next week →</button>
              </div>
              <div className="score-pill">Weekly Score: {weeklyCompletionRate}%</div>
            </div>

            <div className="week-list">
              {habits.filter((habit) => !habit.archived).map((habit) => (
                <article key={habit.id} className="week-card">
                  <div className="week-card-head">
                    <div>
                      <h3>{habit.name}</h3>
                      <span className="chip">{habit.category}</span>
                    </div>
                    <button type="button" onClick={() => setHabitToRemove(habit)} className="trash-button" aria-label={`Remove ${habit.name}`}>
                      <Trash2 className="trash-icon" />
                    </button>
                  </div>
                  <div className="week-days">
                    {selectedWeekDates.map((dateKey, index) => (
                      <button
                        key={dateKey}
                        type="button"
                        onClick={() => toggleHabitDate(habit.id, dateKey)}
                        disabled={!isHabitPlannedOnDate(habit, dateKey)}
                        className={habit.checkDates?.[dateKey] ? 'week-day checked' : 'week-day'}
                        aria-pressed={Boolean(habit.checkDates?.[dateKey])}
                        aria-label={`Toggle ${habit.name} for ${daysOfWeek[index]}, ${dateKey}`}
                      >
                        <span>{daysOfWeek[index].slice(0, 1)}</span>
                        <b>{Number(dateKey.slice(8))}</b>
                      </button>
                    ))}
                  </div>
                </article>
              ))}
              {!habits.some((habit) => !habit.archived) && (
                <div className="empty-state-panel">
                  <p className="empty-copy">No habits added yet. Build your weekly tracker by adding a habit.</p>
                  <button type="button" className="goal-button" onClick={() => setActiveTab('habits')}>
                    <Plus className="goal-icon" />
                    <span>Add Habit</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'monthly' && (
          <div className="content-panel">
            <div className="notes-layout">
              <div className="note-picker">
                <h2>Select Day for Notes</h2>
                <p>Pick a date to view or write a note.</p>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => selectDate(e.target.value)}
                  className="date-input"
                />

                <div className="date-list-wrap">
                  <h4>Saved note dates:</h4>
                  <div className="date-list">
                    {noteDates.map((dateStr) => (
                      <button
                        key={dateStr}
                        type="button"
                        onClick={() => selectDate(dateStr)}
                        className={selectedDate === dateStr ? 'date-pill selected' : 'date-pill'}
                      >
                        {dateStr}
                      </button>
                    ))}
                    {noteDates.length === 0 && (
                      <div className="empty-notes">
                        <span className="no-notes">No notes written yet.</span>
                        <button
                          type="button"
                          className="goal-toggle"
                          onClick={() => document.getElementById('daily-note-input')?.focus()}
                        >
                          Write a note
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="note-editor">
                <div className="note-header-row">
                  <h3>Daily Note for: <span>{selectedDate}</span></h3>
                  <button type="button" onClick={() => deleteNote(selectedDate)} className="delete-note-button">
                    <Trash2 className="trash-icon" />
                    <span>Delete Note</span>
                  </button>
                </div>

                <textarea
                  id="daily-note-input"
                  rows="8"
                  placeholder="Write a note for this date..."
                  value={currentNoteText}
                  onChange={(e) => setCurrentNoteText(e.target.value)}
                  className="note-input"
                />
                <button type="button" onClick={saveDailyNote} className="save-button">
                  <Edit3 className="save-icon" />
                  <span>Save Note</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'habits' && (
          <div className="content-panel">
            <div className="section-header">
              <div>
                <h2>Habits</h2>
                <p>Add or remove habits from your tracker.</p>
              </div>
              <button type="button" className="goal-toggle trash-link" onClick={() => setActiveTab('trash')}>
                <Trash2 className="trash-icon" />
                <span>Trash ({habits.filter((habit) => habit.archived).length})</span>
              </button>
            </div>

            <div className="goal-form-panel">
              <h3>Add New Habit</h3>
              <form onSubmit={addHabit} className="goal-form">
                <input
                  id="habit-name-input"
                  type="text"
                  placeholder="e.g., Gym, Read, Journaling..."
                  value={newHabitName}
                  onChange={(e) => setNewHabitName(e.target.value)}
                  className="goal-input"
                />
                <div className="alert-setting-row">
                  <label className="alert-toggle">
                    <input
                      type="checkbox"
                      checked={newHabitAlertEnabled}
                      onChange={(event) => toggleNewHabitAlert(event.target.checked)}
                    />
                    <span>Daily habit alert</span>
                  </label>
                  {newHabitAlertEnabled && (
                    <input
                      type="time"
                      value={newHabitAlertTime}
                      onChange={(event) => setNewHabitAlertTime(event.target.value)}
                      className="alert-time-input"
                      aria-label="Habit alert time"
                    />
                  )}
                </div>
                {!isNativeApp() && <p className="alert-platform-note">Alerts require the Android app. This web version cannot send notifications.</p>}
                <div className="weekday-picker" aria-label="Planned weekdays">
                  {daysOfWeek.map((day) => (
                    <label key={day} className="weekday-option">
                      <input
                        type="checkbox"
                        checked={newHabitWeekdays.includes(day)}
                        onChange={() => toggleNewHabitWeekday(day)}
                      />
                      <span>{day}</span>
                    </label>
                  ))}
                </div>
                <CategorySelect value={newHabitCategory} onChange={setNewHabitCategory} />
                <button type="submit" className="goal-button">
                  <Plus className="goal-icon" />
                  <span>Add Habit</span>
                </button>
              </form>
            </div>

            <div className="goal-grid">
              {!habits.some((habit) => !habit.archived) ? (
                <div className="empty-state-panel">
                  <p className="empty-copy">No habits yet. Add one to start tracking routines.</p>
                  <button
                    type="button"
                    className="goal-button"
                    onClick={() => document.getElementById('habit-name-input')?.focus()}
                  >
                    <Plus className="goal-icon" />
                    <span>Add Your First Habit</span>
                  </button>
                </div>
              ) : habits.filter((habit) => !habit.archived).map((habit) => (
                <div key={habit.id} className="goal-card">
                  <div className="goal-top">
                    <span className="goal-tag">{habit.category}</span>
                    <div className="card-actions">
                      <button
                        type="button"
                        className={habit.starred ? 'star-button active' : 'star-button'}
                        onClick={() => toggleStarHabit(habit.id)}
                        aria-label={habit.starred ? 'Remove from Clear View' : 'Add to Clear View'}
                      >
                        <Star className="toggle-icon" fill={habit.starred ? 'currentColor' : 'none'} />
                      </button>
                      <button type="button" onClick={() => archiveHabit(habit.id)} className="goal-delete" title="Move to Trash" aria-label={`Move ${habit.name} to Trash`}>
                        <Trash2 className="trash-icon" />
                      </button>
                    </div>
                  </div>

                  <h4 className="goal-title">{habit.name}</h4>

                  <div className="habit-schedule-controls">
                    <span>Planned days</span>
                    <div className="weekday-picker compact">
                      {daysOfWeek.map((day) => (
                        <label key={day} className="weekday-option">
                          <input
                            type="checkbox"
                            checked={getHabitWeekdays(habit, getIsoDate(new Date())).includes(day)}
                            onChange={() => toggleHabitWeekday(habit.id, day)}
                          />
                          <span>{day}</span>
                        </label>
                      ))}
                    </div>
                    <div className="alert-setting-row">
                      <label className="alert-toggle">
                        <input
                          type="checkbox"
                          checked={Boolean(habit.alertEnabled)}
                          onChange={(event) => toggleHabitAlert(habit.id, event.target.checked)}
                        />
                        <span>Daily alert</span>
                      </label>
                      {habit.alertEnabled && (
                        <input
                          type="time"
                          value={habit.alertTime || '08:00'}
                          onChange={(event) => updateHabitAlertTime(habit.id, event.target.value)}
                          className="alert-time-input"
                          aria-label={`Alert time for ${habit.name}`}
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      className="goal-toggle"
                      onClick={() => toggleHabitPause(habit.id)}
                    >
                      {isHabitPausedOnDate(habit, getIsoDate(new Date())) ? 'Resume habit' : 'Pause habit'}
                    </button>
                  </div>

                  <div className="goal-actions">
                    <span>Weekly pattern</span>
                    <button
                      type="button"
                      className="goal-toggle"
                      onClick={() => {
                        setSelectedWeekStart(getIsoDate(getWeekStart(new Date(`${selectedDate}T00:00:00`))));
                        setActiveTab('weekly');
                      }}
                    >
                      View week
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'reminders' && (
          <div className="content-panel">
            <div className="section-header">
              <div>
                <h2>Reminders</h2>
                <p>Keep upcoming tasks and routines visible before they slip.</p>
              </div>
            </div>

            <form onSubmit={addReminder} className="reminder-form">
              <input
                id="reminder-title-input"
                type="text"
                value={newReminderTitle}
                onChange={(e) => setNewReminderTitle(e.target.value)}
                placeholder="Add reminder..."
                className="reminder-input"
              />
              <input
                type="date"
                value={newReminderDate}
                onChange={(e) => setNewReminderDate(e.target.value || '')}
                className="reminder-date"
              />
              <input
                type="time"
                value={newReminderTime}
                onChange={(e) => setNewReminderTime(e.target.value || '')}
                className="reminder-time"
              />
              <div className="alert-setting-row">
                <label className="alert-toggle">
                  <input
                    type="checkbox"
                    checked={newReminderAlertEnabled}
                    onChange={(event) => toggleNewReminderAlert(event.target.checked)}
                  />
                  <span>Alert</span>
                </label>
              </div>
              {!isNativeApp() && <p className="alert-platform-note">Alerts require the Android app. This web version cannot send notifications.</p>}
              <button type="submit" className="goal-button">
                <Plus className="goal-icon" />
                <span>Add Reminder</span>
              </button>
            </form>

            <div className="reminder-list">
              {reminders.length === 0 ? (
                <div className="empty-state-panel">
                  <p className="empty-copy">No reminders yet. Schedule a task so it stays visible.</p>
                  <button
                    type="button"
                    className="goal-button"
                    onClick={() => document.getElementById('reminder-title-input')?.focus()}
                  >
                    <Plus className="goal-icon" />
                    <span>Add Reminder</span>
                  </button>
                </div>
              ) : (
                reminders.map((reminder) => (
                  <div key={reminder.id} className={reminder.done ? 'reminder-item done' : 'reminder-item'}>
                    <button type="button" className="check-toggle" onClick={() => toggleReminder(reminder.id)}>
                      {reminder.done ? <CheckCircle2 className="toggle-icon" /> : <span className="tiny-dot" />}
                    </button>

                    <div className="reminder-copy">
                      <strong>{reminder.title}</strong>
                      <div className="reminder-schedule-edit">
                        <input
                          type="date"
                          value={reminder.date}
                          onChange={(event) => updateReminderSchedule(reminder.id, 'date', event.target.value)}
                          className="reminder-date"
                          aria-label={`Date for ${reminder.title}`}
                        />
                        <input
                          type="time"
                          value={reminder.time}
                          onChange={(event) => updateReminderSchedule(reminder.id, 'time', event.target.value)}
                          className="reminder-time"
                          aria-label={`Time for ${reminder.title}`}
                        />
                      </div>
                      <label className="alert-toggle reminder-alert-toggle">
                        <input
                          type="checkbox"
                          checked={Boolean(reminder.alertEnabled)}
                          onChange={(event) => toggleReminderAlert(reminder.id, event.target.checked)}
                        />
                        <span>Alert</span>
                      </label>
                    </div>

                    <button type="button" className="trash-button" onClick={() => deleteReminder(reminder.id)}>
                      <Trash2 className="trash-icon" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'analysis' && (
          <div className="content-panel">
            <div className="section-header">
              <div>
                <h2>Analysis & Progress</h2>
                <p>Review consistency and goal completion in one place.</p>
              </div>
            </div>

            <div className="month-navigation">
              <button
                type="button"
                className="date-nav-button"
                onClick={() => setAnalysisMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
              >
                ← Previous month
              </button>
              <strong>{analysisMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</strong>
              <button
                type="button"
                className="date-nav-button"
                disabled={analysisMonth.getFullYear() === new Date().getFullYear() && analysisMonth.getMonth() === new Date().getMonth()}
                onClick={() => setAnalysisMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
              >
                Next month →
              </button>
            </div>

            <div className="analysis-grid monthly-metrics">
              <div className="metric-card">
                <span>Monthly completion</span>
                <strong>{monthlyCompletionRate}%</strong>
              </div>
              <div className="metric-card">
                <span>Best habit</span>
                <strong className="metric-detail">{bestMonthHabit?.habit.name || 'No results yet'}</strong>
              </div>
              <div className="metric-card">
                <span>Needs attention</span>
                <strong className="metric-detail">{attentionMonthHabit?.habit.name || 'No results yet'}</strong>
              </div>
              <div className="metric-card">
                <span>Compared with last month</span>
                <strong>{monthlyComparison > 0 ? '+' : ''}{monthlyComparison} points</strong>
              </div>
            </div>

            <div className="analysis-grid">
              <div className="metric-card">
                <span>Weekly consistency</span>
                <strong>{weeklyCompletionRate}%</strong>
              </div>
              <div className="metric-card">
                <span>Goals completed</span>
                <strong>{completedGoalCount}</strong>
              </div>
              <div className="metric-card">
                <span>Open reminders</span>
                <strong>{reminders.filter((reminder) => !reminder.done).length}</strong>
              </div>
            </div>

            <div className="analysis-period-controls" aria-label="Graph period">
              <button type="button" className={analysisPeriod === 'week' ? 'period-button active' : 'period-button'} onClick={() => setAnalysisPeriod('week')}>Week</button>
              <button type="button" className={analysisPeriod === 'month' ? 'period-button active' : 'period-button'} onClick={() => setAnalysisPeriod('month')}>Month</button>
            </div>

            <div className="analysis-graphs">
              {[
                { title: 'Habits', stats: graphHabitStats, bars: graphData.Habits },
                { title: 'Goals', stats: graphGoalStats, bars: graphData.Goals },
                { title: 'Combined', stats: graphCombinedStats, bars: graphData.Combined },
              ].map((graph) => (
                <section key={graph.title} className="analysis-graph-card" aria-label={`${graph.title} completion graph`}>
                  <div className="analysis-graph-head">
                    <h3>{graph.title}</h3>
                    <strong>{graph.stats.possible > 0 ? `${graph.stats.rate}%` : 'No data'}</strong>
                  </div>
                  {graph.stats.possible > 0 ? (
                    <>
                      <svg className="line-graph" viewBox="0 0 300 110" role="img" aria-label={graph.bars.map((bar) => `${bar.label}: ${bar.rate}%`).join(', ')}>
                        <path className="grid-line" d="M6 8H294M6 55H294M6 102H294" />
                        <polyline points={graph.bars.map((bar, i) => `${6 + (i * 288) / Math.max(1, graph.bars.length - 1)},${102 - bar.rate * 0.94}`).join(' ')} />
                        {graph.bars.map((bar, i) => (
                          <circle key={`${bar.label}-${i}`} cx={6 + (i * 288) / Math.max(1, graph.bars.length - 1)} cy={102 - bar.rate * 0.94} r={graph.bars.length > 10 ? 1.8 : 3.5} />
                        ))}
                      </svg>
                      <div className="graph-range">
                        <span>{graph.bars[0]?.label}</span>
                        <span>{graph.bars[graph.bars.length - 1]?.label}</span>
                      </div>
                    </>
                  ) : (
                    <p className="empty-copy">Nothing was planned for this period.</p>
                  )}
                </section>
              ))}
            </div>

            {yearWrapVisible && <section className="year-wrap-section">
              <div className="year-wrap-header">
                <div>
                  <p className="eyebrow">Year Wrap</p>
                  <h3>{wrapYear}</h3>
                </div>
                <div className="year-wrap-controls">
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Previous year"
                    onClick={() => {
                      setWrapYear((year) => year - 1);
                      setWrapCardIndex(0);
                      window.requestAnimationFrame(() => snapYearWrapToIndex(0));
                    }}
                  >
                    <ChevronLeft />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Next year"
                    disabled={wrapYear >= new Date().getFullYear()}
                    onClick={() => {
                      setWrapYear((year) => year + 1);
                      setWrapCardIndex(0);
                      window.requestAnimationFrame(() => snapYearWrapToIndex(0));
                    }}
                  >
                    <ChevronRight />
                  </button>
                </div>
              </div>

              <div
                ref={wrapTrackRef}
                className="year-wrap-track"
                onPointerDown={(event) => {
                  if (event.pointerType === 'touch') return;
                  const track = event.currentTarget;
                  wrapDragRef.current = { active: true, startX: event.clientX, startScroll: track.scrollLeft };
                  track.setPointerCapture?.(event.pointerId);
                  track.classList.add('dragging');
                }}
                onPointerMove={(event) => {
                  if (!wrapDragRef.current.active) return;
                  event.currentTarget.scrollLeft = wrapDragRef.current.startScroll - (event.clientX - wrapDragRef.current.startX);
                }}
                onPointerUp={(event) => {
                  if (!wrapDragRef.current.active) return;
                  wrapDragRef.current.active = false;
                  event.currentTarget.classList.remove('dragging');
                  snapYearWrapToIndex(wrapCardIndex);
                }}
                onPointerCancel={(event) => {
                  wrapDragRef.current.active = false;
                  event.currentTarget.classList.remove('dragging');
                }}
                onScroll={(event) => {
                  const track = event.currentTarget;
                  const card = track.querySelector('.year-wrap-card');
                  if (!card) return;
                  const nextIndex = Math.round(track.scrollLeft / (card.getBoundingClientRect().width + 12));
                  setWrapCardIndex(Math.max(0, Math.min(wrapCards.length - 1, nextIndex)));
                }}
              >
                {wrapCards.map((card, index) => (
                  <article key={card.label} className={index === wrapCardIndex ? 'year-wrap-card active' : 'year-wrap-card'}>
                    <span className="year-wrap-card-label">{card.label}</span>
                    <strong className="year-wrap-card-value">{card.value}</strong>
                    <p>{card.detail}</p>
                    <span className="year-wrap-card-number">{index + 1} / {wrapCards.length}</span>
                  </article>
                ))}
              </div>

              <div className="year-wrap-footer">
                <div className="year-wrap-dots" aria-label="Year Wrap cards">
                  {wrapCards.map((card, index) => (
                    <button
                      key={card.label}
                      type="button"
                      className={index === wrapCardIndex ? 'year-wrap-dot active' : 'year-wrap-dot'}
                      aria-label={`Show ${card.label}`}
                      onClick={() => snapYearWrapToIndex(index)}
                    />
                  ))}
                </div>
                <button type="button" className="goal-button share-wrap-button" onClick={shareYearWrap}>
                  <Share2 className="goal-icon" />
                  <span>Share image</span>
                </button>
              </div>
            </section>}
          </div>
        )}

        {activeTab === 'trash' && (
          <TrashPage
            habits={habits.filter((habit) => habit.archived)}
            onRestore={restoreHabit}
            onDelete={setHabitToRemove}
            onEmpty={emptyTrash}
          />
        )}

        {activeTab === 'help' && <HelpPage onOpenPrivacy={() => setActiveTab('privacy')} />}

        {activeTab === 'privacy' && (
          <div className="content-panel privacy-page">
            <div className="section-header">
              <div>
                <h2>Privacy</h2>
                <p>How Crysta handles your information.</p>
              </div>
            </div>

            <section className="privacy-section">
              <h3>What Crysta stores</h3>
              <p>Crysta stores your habits, habit schedules and check-ins, goals and goal check-ins, reminders, daily notes, star selections, habits in Trash, theme choice, sound setting, and Weekly Cut decisions.</p>
            </section>

            <section className="privacy-section">
              <h3>Where it is stored</h3>
              <p>On the web, data is stored in this browser using localStorage. In the Android app, data is stored on the device using Capacitor Preferences. Crysta does not create an account or maintain a cloud database.</p>
              <p>When the Android app is first used, valid existing web-style data in browser storage may be migrated into Preferences. Unreadable saved values are not overwritten automatically.</p>
            </section>

            <section className="privacy-section">
              <h3>Notifications</h3>
              <p>Optional reminder, habit, and goal alerts are scheduled locally on Android. Notification permission is requested only when you enable an alert. Crysta does not send notification data to an external server.</p>
            </section>

            <section className="privacy-section">
              <h3>Sharing and backups</h3>
              <p>Saving a backup creates a file in your device’s downloads. Year Wrap sharing creates an image. These actions run only when you choose them, and Android or your browser may let you send that file through another app. Crysta itself does not upload or receive those files.</p>
            </section>

            <section className="privacy-section">
              <h3>Third-party platforms</h3>
              <p>The web app may be hosted by Vercel and is subject to its hosting infrastructure. Android distribution, updates, and app-store services are provided by Google and may collect platform-level information under Google policies. The Crysta code does not include analytics or advertising trackers.</p>
            </section>

            <section className="privacy-section">
              <h3>Deleting data</h3>
              <p>You can delete individual items in the app. Clearing browser site data removes web storage. On Android, uninstalling the app or clearing its app data removes locally stored Preferences. Save a backup before clearing data if you want to keep it.</p>
            </section>

          </div>
        )}

        {activeTab === 'goals' && (
          <div className="content-panel">
            <div className="section-header">
              <div>
                <h2>Goals</h2>
                <p>Create goals and track them daily from the dashboard.</p>
              </div>
            </div>

            <div className="goal-form-panel">
              <h3>Set New Goal</h3>
              <form onSubmit={addGoal} className="goal-form">
                <input
                  id="goal-title-input"
                  type="text"
                  placeholder="e.g., Read 3 books, Finish online course..."
                  value={newGoalTitle}
                  onChange={(e) => setNewGoalTitle(e.target.value)}
                  className="goal-input"
                />
                <input
                  type="date"
                  value={newGoalDate}
                  min={getIsoDate(new Date())}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (!value || value >= getIsoDate(new Date())) setNewGoalDate(value);
                  }}
                  className="goal-date"
                />
                <div className="alert-setting-row">
                  <label className="alert-toggle">
                    <input
                      type="checkbox"
                      checked={newGoalAlertEnabled}
                      onChange={(event) => toggleNewGoalAlert(event.target.checked)}
                    />
                    <span>Daily goal alert</span>
                  </label>
                  {newGoalAlertEnabled && (
                    <input
                      type="time"
                      value={newGoalAlertTime}
                      onChange={(event) => setNewGoalAlertTime(event.target.value)}
                      className="alert-time-input"
                      aria-label="Goal alert time"
                    />
                  )}
                </div>
                {!isNativeApp() && <p className="alert-platform-note">Alerts require the Android app. This web version cannot send notifications.</p>}
                <button type="submit" className="goal-button">
                  <Plus className="goal-icon" />
                  <span>Add Goal</span>
                </button>
              </form>
            </div>

            <div className="goal-grid">
              {goals.length === 0 ? (
                <div className="empty-state-panel">
                  <p className="empty-copy">No goals yet. Create a target and track it day by day.</p>
                  <button
                    type="button"
                    className="goal-button"
                    onClick={() => document.getElementById('goal-title-input')?.focus()}
                  >
                    <Plus className="goal-icon" />
                    <span>Add Your First Goal</span>
                  </button>
                </div>
              ) : goals.map((goal) => {
                const goalProgress = getGoalProgress(goal);
                const isCompleted = isGoalCompleted(goal);

                return (
                  <div key={goal.id} className="goal-card">
                    <div className="goal-top">
                      <span className="goal-tag">Target: {goal.targetDate}</span>
                      <div className="card-actions">
                        <button
                          type="button"
                          className={goal.starred ? 'star-button active' : 'star-button'}
                          onClick={() => toggleStarGoal(goal.id)}
                          aria-label={goal.starred ? 'Remove from Clear View' : 'Add to Clear View'}
                        >
                          <Star className="toggle-icon" fill={goal.starred ? 'currentColor' : 'none'} />
                        </button>
                        <button type="button" onClick={() => deleteGoal(goal.id)} className="goal-delete">
                          <Trash2 className="trash-icon" />
                        </button>
                      </div>
                    </div>

                    <h4 className={isCompleted ? 'goal-title done' : 'goal-title'}>{goal.title}</h4>

                    <div className="progress-wrap">
                      <div className="progress-bar">
                        <span style={{ width: `${Math.max(goalProgress.percent, 4)}%` }} />
                      </div>
                      <small>{goalProgress.percent}%</small>
                    </div>

                    <div className="alert-setting-row">
                      <label className="alert-toggle">
                        <input
                          type="checkbox"
                          checked={Boolean(goal.alertEnabled)}
                          onChange={(event) => toggleGoalAlert(goal.id, event.target.checked)}
                        />
                        <span>Daily alert</span>
                      </label>
                      {goal.alertEnabled && (
                        <input
                          type="time"
                          value={goal.alertTime || '08:00'}
                          onChange={(event) => updateGoalAlertTime(goal.id, event.target.value)}
                          className="alert-time-input"
                          aria-label={`Alert time for ${goal.title}`}
                        />
                      )}
                    </div>
                    <div className="goal-actions">
                      <span>Status: {isCompleted ? 'Completed 🎉' : 'In Progress'}</span>
                      <button
                        type="button"
                        onClick={() => toggleGoalCompletion(goal.id)}
                        className={isCompleted ? 'goal-toggle completed' : 'goal-toggle'}
                      >
                        {isCompleted ? 'Mark Incomplete' : 'Complete Goal'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {mobileMoreOpen && (
        <div className="menu-backdrop" aria-hidden="true" onClick={() => setMobileMoreOpen(false)} />
      )}
      {mobileMoreOpen && (
        <div className="mobile-more-menu" role="menu" aria-label="More pages">
          {[
            { id: 'weekly', label: 'Weekly Grid', icon: CheckCircle2 },
            { id: 'monthly', label: 'Calendar', icon: CalendarIcon },
            { id: 'reminders', label: 'Reminders', icon: Bell },
            { id: 'trash', label: 'Trash', icon: Trash2 },
            { id: 'help', label: 'Help & support', icon: LifeBuoy },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className="mobile-more-item"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMoreOpen(false);
                }}
              >
                <Icon className="mobile-nav-icon" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            role="menuitem"
            className="mobile-more-item"
            onClick={() => {
              exportAppData();
              setMobileMoreOpen(false);
            }}
          >
            <Download className="mobile-nav-icon" />
            <span>Save backup</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="mobile-more-item"
            onClick={() => {
              openImportPicker();
              setMobileMoreOpen(false);
            }}
          >
            <Upload className="mobile-nav-icon" />
            <span>Restore backup</span>
          </button>
          <button type="button" role="menuitem" className="mobile-more-item" onClick={toggleSound}>
            {soundOn ? <Volume2 className="mobile-nav-icon" /> : <VolumeX className="mobile-nav-icon" />}
            <span>{soundOn ? 'App sounds: on' : 'App sounds: off'}</span>
          </button>
        </div>
      )}

      {habitToRemove && (
        <div className="dialog-backdrop" onClick={() => setHabitToRemove(null)}>
          <div className="remove-dialog" role="dialog" aria-modal="true" aria-label="Remove habit" onClick={(e) => e.stopPropagation()}>
            <h3>Remove “{habitToRemove.name}”?</h3>
            <p>{habitToRemove.archived ? 'This cannot be undone.' : 'You can restore it from Trash for 30 days.'}</p>
            {!habitToRemove.archived && (
              <button type="button" onClick={() => moveToRecentlyDeleted(habitToRemove.id)}>Move to Trash</button>
            )}
            <button type="button" className="danger" onClick={() => deleteForever(habitToRemove.id)}>Delete forever</button>
            <button type="button" onClick={() => setHabitToRemove(null)}>Cancel</button>
          </div>
        </div>
      )}
      {savedBackup && <BackupDialog backup={savedBackup} onClose={() => setSavedBackup(null)} />}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={activeTab === 'dashboard' ? 'mobile-nav-item active' : 'mobile-nav-item'}
          onClick={() => {
            setActiveTab('dashboard');
            setMobileMoreOpen(false);
          }}
        >
          <CrystalIcon className="mobile-nav-icon" />
          <span>Today</span>
        </button>
        <button
          type="button"
          className={activeTab === 'habits' ? 'mobile-nav-item active' : 'mobile-nav-item'}
          onClick={() => {
            setActiveTab('habits');
            setMobileMoreOpen(false);
          }}
        >
          <Plus className="mobile-nav-icon" />
          <span>Habits</span>
        </button>
        <button
          type="button"
          className={activeTab === 'goals' ? 'mobile-nav-item active' : 'mobile-nav-item'}
          onClick={() => {
            setActiveTab('goals');
            setMobileMoreOpen(false);
          }}
        >
          <Award className="mobile-nav-icon" />
          <span>Goals</span>
        </button>
        <button
          type="button"
          className={activeTab === 'analysis' ? 'mobile-nav-item active' : 'mobile-nav-item'}
          onClick={() => {
            setActiveTab('analysis');
            setMobileMoreOpen(false);
          }}
        >
          <TrendingUp className="mobile-nav-icon" />
          <span>Progress</span>
        </button>
      </nav>
    </div>
  );
}
