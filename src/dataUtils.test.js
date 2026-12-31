import { describe, expect, it } from 'vitest';
import {
  buildBackup,
  calculateHabitPeriodStats,
  getDateRange,
  getIsoDate,
  getUnreadableStorageKeys,
  getWeekDates,
  getWeekStart,
  isHabitPlannedOnDate,
  isYearWrapVisible,
  calculateCombinedPeriodStats,
  isValidIsoDate,
  migrateHabit,
  validateBackup,
} from './dataUtils.js';

const iso = (year, month, day) => getIsoDate(new Date(year, month - 1, day));

describe('date helpers', () => {
  it('formats local calendar dates without UTC rollover', () => {
    expect(iso(2026, 12, 22)).toBe('2026-12-22');
  });

  it('validates real ISO dates', () => {
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
  });

  it('starts a week on Monday and returns seven dates', () => {
    const start = getWeekStart(new Date(2026, 11, 22));
    expect(getIsoDate(start)).toBe('2026-12-21');
    expect(getWeekDates(start)).toEqual([
      '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24',
      '2026-12-25', '2026-12-26', '2026-12-27',
    ]);
  });

  it('builds inclusive date ranges', () => {
    expect(getDateRange('2026-12-29', '2027-01-02')).toEqual([
      '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02',
    ]);
  });
});

describe('Year Wrap visibility', () => {
  it('is hidden on 24 December', () => {
    expect(isYearWrapVisible(new Date(2026, 11, 24))).toBe(false);
  });

  it('is visible on 25 December', () => {
    expect(isYearWrapVisible(new Date(2026, 11, 25))).toBe(true);
  });

  it('is visible on 31 December', () => {
    expect(isYearWrapVisible(new Date(2026, 11, 31))).toBe(true);
  });

  it('is hidden on 1 January', () => {
    expect(isYearWrapVisible(new Date(2027, 0, 1))).toBe(false);
  });
});

describe('habit and combined scores', () => {
  it('counts only planned, unpaused dates after creation', () => {
    const habit = {
      name: 'Walk',
      createdAt: '2026-12-20',
      weekdays: ['Mon', 'Tue'],
      scheduleChanges: [],
      pausePeriods: [{ startDate: '2026-12-22', endDate: '2026-12-22' }],
      checkDates: { '2026-12-21': true },
    };

    expect(isHabitPlannedOnDate(habit, '2026-12-20')).toBe(false);
    expect(isHabitPlannedOnDate(habit, '2026-12-21')).toBe(true);
    expect(isHabitPlannedOnDate(habit, '2026-12-22')).toBe(false);

    const stats = calculateHabitPeriodStats([habit], getWeekDates('2026-12-21'));
    expect(stats).toEqual({ possible: 1, checked: 1, rate: 100 });
  });

  it('calculates combined totals rather than averaging percentages', () => {
    const habits = [{
      name: 'Walk', createdAt: '2026-12-01', weekdays: ['Mon', 'Tue'],
      scheduleChanges: [], pausePeriods: [], checkDates: { '2026-12-21': true },
    }];
    const goals = [{
      startDate: '2026-12-21', targetDate: '2026-12-22', dailyTrack: { '2026-12-22': true },
    }];

    const combined = calculateCombinedPeriodStats(habits, goals, getWeekDates('2026-12-21'));
    expect(combined.possible).toBe(4);
    expect(combined.checked).toBe(2);
    expect(combined.rate).toBe(50);
  });

  it('uses schedule history effective for past dates', () => {
    const habit = {
      name: 'Read',
      createdAt: '2026-01-01',
      weekdays: ['Mon'],
      scheduleChanges: [{ effectiveFrom: '2026-12-01', weekdays: ['Tue'] }],
      pausePeriods: [],
      checkDates: {},
    };

    expect(isHabitPlannedOnDate(habit, '2026-11-30')).toBe(true);
    expect(isHabitPlannedOnDate(habit, '2026-12-01')).toBe(true);
    expect(isHabitPlannedOnDate(habit, '2026-12-02')).toBe(false);
  });
});

describe('backups', () => {
  it('validates and round-trips a Crysta backup', () => {
    const backup = buildBackup({
      habits: [{ name: 'Walk', category: 'Habit', createdAt: '2026-12-01', weekdays: ['Mon'], scheduleChanges: [], pausePeriods: [], checkDates: {} }],
      dailyNotes: {},
      goals: [],
      reminders: [],
      theme: 'dark',
      weeklyCut: {},
    }, new Date('2026-12-22T12:00:00Z'));

    expect(validateBackup(backup)).toBe(true);
    expect(JSON.parse(JSON.stringify(backup))).toEqual(backup);
  });

  it('rejects backups with wrong shape or invalid notes', () => {
    expect(validateBackup({ app: 'Crysta', version: 1, data: {} })).toBe(false);
    expect(validateBackup(buildBackup({
      habits: [], dailyNotes: { '2026-02-29': 'bad date' }, goals: [], reminders: [], theme: 'light', weeklyCut: {},
    }))).toBe(false);
  });

  it('detects unreadable saved values without changing storage', () => {
    const values = {
      tracker_habits: '{bad json',
      tracker_notes: '{}',
      tracker_goals: '{}',
      tracker_reminders: '[]',
      tracker_theme: 'light',
      tracker_weekly_cut: '{}',
    };
    const storage = { getItem: (key) => values[key] ?? null };

    const unreadable = getUnreadableStorageKeys(storage);
    expect(unreadable.has('tracker_habits')).toBe(true);
    expect(unreadable.has('tracker_goals')).toBe(true);
    expect(unreadable.has('tracker_theme')).toBe(false);
  });
});

describe('old habit migration', () => {
  it('migrates legacy days to weekdays and every-day habits by default', () => {
    const migrated = migrateHabit({
      id: 1,
      name: 'Old habit',
      category: 'Habit',
      days: { Mon: true, Tue: false, Wed: true, Thu: false, Fri: false, Sat: false, Sun: false },
      checkDates: {},
    }, '2026-12-01');

    expect(migrated.weekdays).toEqual(['Mon', 'Wed']);
    expect(migrated.scheduleChanges).toEqual([]);
    expect(migrated.pausePeriods).toEqual([]);
    expect(migrateHabit({ id: 2, name: 'Every day', category: 'Habit' }, '2026-12-01').weekdays)
      .toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  });
});
