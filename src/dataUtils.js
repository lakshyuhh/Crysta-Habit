export const allWeekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const getIsoDate = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().split('T')[0];

export const isValidIsoDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00`);
  return !Number.isNaN(date.getTime()) && getIsoDate(date) === value;
};

export const getWeekStart = (date) => {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
};

export const getWeekDates = (weekStart) => {
  const start = typeof weekStart === 'string' ? new Date(`${weekStart}T00:00:00`) : weekStart;
  return allWeekdays.map((_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return getIsoDate(date);
  });
};

export const getDateRange = (startDate, endDate) => {
  const dates = [];
  const current = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  while (current <= end) {
    dates.push(getIsoDate(current));
    current.setDate(current.getDate() + 1);
  }
  return dates;
};

export const getDayKey = (dateKey) => {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return names[new Date(`${dateKey}T00:00:00`).getDay()];
};

export const getHabitWeekdays = (habit, dateKey) => {
  if (!dateKey) return [...(habit?.weekdays || allWeekdays)];
  const changes = Array.isArray(habit?.scheduleChanges) ? habit.scheduleChanges : [];
  const applicable = changes
    .filter((change) => typeof change?.effectiveFrom === 'string' && isValidIsoDate(change.effectiveFrom) && change.effectiveFrom <= dateKey)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return applicable[0]?.weekdays && Array.isArray(applicable[0].weekdays)
    ? [...applicable[0].weekdays]
    : [...(habit?.weekdays || allWeekdays)];
};

export const isHabitPausedOnDate = (habit, dateKey) => {
  if (!habit || !dateKey) return false;
  const periods = Array.isArray(habit.pausePeriods) ? habit.pausePeriods : [];
  return periods.some((period) => {
    const start = period?.startDate;
    const end = period?.endDate || '9999-12-31';
    return typeof start === 'string' && isValidIsoDate(start) && dateKey >= start && dateKey <= end;
  });
};

export const isHabitPlannedOnDate = (habit, dateKey) => {
  if (!habit || !isValidIsoDate(dateKey)) return false;
  if (habit.createdAt && dateKey < habit.createdAt) return false;
  if (isHabitPausedOnDate(habit, dateKey)) return false;
  return getHabitWeekdays(habit, dateKey).includes(getDayKey(dateKey));
};

export const isYearWrapVisible = (date = new Date()) =>
  date.getMonth() === 11 && date.getDate() >= 25 && date.getDate() <= 31;

export const calculateGoalPeriodStats = (goals, dateKeys) => {
  const safeGoals = Array.isArray(goals) ? goals : [];
  const possible = safeGoals.reduce((total, goal) => {
    if (!goal || !goal.startDate || !goal.targetDate) return total;
    return total + dateKeys.filter((dateKey) =>
      dateKey >= goal.startDate && dateKey <= goal.targetDate
    ).length;
  }, 0);
  const checked = safeGoals.reduce((total, goal) => {
    const dailyTrack = goal?.dailyTrack || {};
    return total + dateKeys.filter((dateKey) =>
      dateKey >= goal.startDate && dateKey <= goal.targetDate && Boolean(dailyTrack[dateKey])
    ).length;
  }, 0);
  return { possible, checked, rate: possible > 0 ? Math.round((checked / possible) * 100) : 0 };
};

export const calculateCombinedPeriodStats = (habits, goals, dateKeys) => {
  const habitStats = calculateHabitPeriodStats(habits, dateKeys);
  const goalStats = calculateGoalPeriodStats(goals, dateKeys);
  const possible = habitStats.possible + goalStats.possible;
  const checked = habitStats.checked + goalStats.checked;
  return { possible, checked, habitStats, goalStats, rate: possible > 0 ? Math.round((checked / possible) * 100) : 0 };
};

export const calculateHabitPeriodStats = (habits, dateKeys) => {
  const safeHabits = Array.isArray(habits) ? habits : [];
  const possible = safeHabits.reduce((total, habit) =>
    total + dateKeys.filter((dateKey) => isHabitPlannedOnDate(habit, dateKey)).length,
  0);
  const checked = safeHabits.reduce((total, habit) =>
    total + dateKeys.filter((dateKey) =>
      isHabitPlannedOnDate(habit, dateKey) && Boolean(habit.checkDates?.[dateKey])
    ).length,
  0);
  return { possible, checked, rate: possible > 0 ? Math.round((checked / possible) * 100) : 0 };
};

export const migrateHabit = (habit, fallbackCreatedAt) => {
  if (!habit || typeof habit !== 'object' || Array.isArray(habit)) return null;
  const legacyDays = habit.days && typeof habit.days === 'object' && !Array.isArray(habit.days)
    ? habit.days
    : {};
  const checkDates = habit.checkDates && typeof habit.checkDates === 'object' && !Array.isArray(habit.checkDates)
    ? { ...habit.checkDates }
    : {};
  const checkDateKeys = Object.keys(checkDates).filter(isValidIsoDate).sort();
  const weekdays = Array.isArray(habit.weekdays) && habit.weekdays.length > 0
    ? habit.weekdays.filter((day) => allWeekdays.includes(day))
    : Object.keys(legacyDays).length > 0
      ? allWeekdays.filter((day) => Boolean(legacyDays[day]))
      : [...allWeekdays];

  return {
    ...habit,
    name: typeof habit.name === 'string' ? habit.name : '',
    category: typeof habit.category === 'string' ? habit.category : 'Habit',
    createdAt: typeof habit.createdAt === 'string' && isValidIsoDate(habit.createdAt)
      ? habit.createdAt
      : (checkDateKeys[0] || fallbackCreatedAt),
    weekdays: weekdays.length > 0 ? weekdays : [...allWeekdays],
    scheduleChanges: Array.isArray(habit.scheduleChanges) ? habit.scheduleChanges : [],
    pausePeriods: Array.isArray(habit.pausePeriods) ? habit.pausePeriods : [],
    checkDates,
    starred: Boolean(habit.starred),
    archived: Boolean(habit.archived),
    deletedAt: typeof habit.deletedAt === 'string' ? habit.deletedAt : null,
    archivedAt: typeof habit.archivedAt === 'string' ? habit.archivedAt : null,
  };
};

export const validateBackup = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (value.app !== 'Crysta' || value.version !== 1 || !value.data || typeof value.data !== 'object') return false;
  const { habits, dailyNotes, goals, reminders, theme, weeklyCut } = value.data;
  if (!Array.isArray(habits) || !Array.isArray(goals) || !Array.isArray(reminders)) return false;
  if (!dailyNotes || typeof dailyNotes !== 'object' || Array.isArray(dailyNotes)) return false;
  if (theme !== undefined && theme !== 'light' && theme !== 'dark') return false;
  if (weeklyCut !== undefined && (!weeklyCut || typeof weeklyCut !== 'object' || Array.isArray(weeklyCut))) return false;

  if (!habits.every((habit) => habit && typeof habit === 'object' && !Array.isArray(habit) &&
    typeof habit.name === 'string' && typeof habit.category === 'string')) return false;
  if (!goals.every((goal) => goal && typeof goal === 'object' && !Array.isArray(goal) &&
    typeof goal.title === 'string' && typeof goal.startDate === 'string' && typeof goal.targetDate === 'string')) return false;
  if (!reminders.every((reminder) => reminder && typeof reminder === 'object' && !Array.isArray(reminder) &&
    typeof reminder.title === 'string' && typeof reminder.date === 'string' && typeof reminder.time === 'string')) return false;
  return Object.entries(dailyNotes).every(([date, note]) => isValidIsoDate(date) && typeof note === 'string');
};

export const buildBackup = ({ habits, dailyNotes, goals, reminders, theme, weeklyCut }, exportedAt = new Date()) => ({
  app: 'Crysta',
  version: 1,
  exportedAt: exportedAt.toISOString(),
  data: { habits, dailyNotes, goals, reminders, theme, weeklyCut },
});

export const getUnreadableStorageKeys = (storage) => {
  const unreadable = new Set();
  const keys = ['tracker_habits', 'tracker_notes', 'tracker_goals', 'tracker_reminders', 'tracker_theme', 'tracker_weekly_cut'];
  keys.forEach((key) => {
    const saved = storage.getItem(key);
    if (saved === null) return;
    if (key === 'tracker_theme') {
      if (saved !== 'light' && saved !== 'dark') unreadable.add(key);
      return;
    }
    try {
      const parsed = JSON.parse(saved);
      if (key === 'tracker_notes' && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) unreadable.add(key);
      if (key.endsWith('_habits') || key.endsWith('_goals') || key.endsWith('_reminders') || key === 'tracker_weekly_cut') {
        if (key === 'tracker_weekly_cut') {
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) unreadable.add(key);
        } else if (!Array.isArray(parsed)) {
          unreadable.add(key);
        }
      }
    } catch {
      unreadable.add(key);
    }
  });
  return unreadable;
};
