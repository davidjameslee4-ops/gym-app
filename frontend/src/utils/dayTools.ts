import { WorkoutDay, WorkoutLog, WorkoutSession } from '@/src/types/workout';
import { dateKey } from '@/src/utils/exerciseCompletion';

export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

/** Maps a weekday name ("Monday".."Sunday") to 0..6 (Monday = 0). Returns -1 if not a standard weekday. */
export const weekdayIndex = (dayName: string | null | undefined): number => {
  if (typeof dayName !== 'string') return -1;
  const normalized = dayName.trim().toLowerCase();
  return WEEKDAYS.findIndex(w => w.toLowerCase() === normalized);
};

/** Weekday index (0..6, Monday = 0) for a WorkoutDay, falling back to its array index if legacy/custom. */
export const dayWeekdayIndex = (
  day: Pick<WorkoutDay, 'name'> | null | undefined,
  fallbackIndex: number = -1,
): number => {
  const idx = weekdayIndex(day?.name);
  if (idx !== -1) return idx;
  return fallbackIndex >= 0 && fallbackIndex <= 6 ? fallbackIndex : -1;
};

/** The name to show for a day: its custom name if set, otherwise the weekday. */
export const dayTitle = (day: Pick<WorkoutDay, 'name' | 'title'> | null | undefined): string => {
  if (!day) return '';
  const custom = typeof day.title === 'string' ? day.title.trim() : '';
  return custom || day.name;
};

/** True when the day has a custom name that differs from the weekday label. */
export const hasCustomTitle = (day: Pick<WorkoutDay, 'name' | 'title'> | null | undefined): boolean => {
  if (!day || typeof day.title !== 'string') return false;
  const custom = day.title.trim();
  return custom.length > 0 && custom !== day.name;
};

/** Slot label including AM/PM session when set: e.g. "Monday · AM" or "Monday". */
export const daySessionLabel = (
  day: Pick<WorkoutDay, 'name' | 'session'> | null | undefined,
): string => {
  if (!day) return '';
  return day.session ? `${day.name} · ${day.session}` : day.name;
};

/** Log display name for History/backfill: e.g. "Push Day (Monday · AM)", "Monday · AM", or "Monday". */
export const dayLogName = (
  day: Pick<WorkoutDay, 'name' | 'title' | 'session'> | null | undefined,
): string => {
  if (!day) return '';
  const slot = daySessionLabel(day);
  return hasCustomTitle(day) ? `${dayTitle(day)} (${slot})` : slot;
};

const sessionOrder = (session?: WorkoutSession): number => {
  if (session === 'AM') return 0;
  if (session === 'PM') return 1;
  return 2;
};

/**
 * Returns all WorkoutDay sessions scheduled for a given weekday index (0 = Monday .. 6 = Sunday),
 * ordered AM before PM. Falls back to array index only for legacy programs without standard weekday names.
 */
export const daysForWeekday = (
  days: WorkoutDay[] | undefined,
  targetWeekdayIndex: number,
): WorkoutDay[] => {
  if (!Array.isArray(days) || days.length === 0) return [];
  if (targetWeekdayIndex < 0 || targetWeekdayIndex > 6) return [];

  const matched = days.filter(d => weekdayIndex(d?.name) === targetWeekdayIndex);
  if (matched.length > 0) {
    return matched.slice().sort((a, b) => sessionOrder(a.session) - sessionOrder(b.session));
  }

  const fallback = days[targetWeekdayIndex];
  if (fallback && weekdayIndex(fallback.name) === -1) {
    return [fallback];
  }
  return [];
};

const sameWeekday = (a: Pick<WorkoutDay, 'name'>, b: Pick<WorkoutDay, 'name'>): boolean => {
  const ia = weekdayIndex(a.name);
  const ib = weekdayIndex(b.name);
  if (ia !== -1 && ib !== -1) return ia === ib;
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
};

/** Count how many sessions exist for the given day's weekday. */
export const countSessionsForWeekday = (
  days: WorkoutDay[] | undefined,
  dayName: string,
): number => {
  if (!Array.isArray(days)) return 0;
  const probe = { name: dayName };
  return days.filter(d => d && sameWeekday(d, probe)).length;
};

/** True when this day's weekday currently has only 1 session and can be split into AM & PM. */
export const canDuplicateDayForAmPm = (
  days: WorkoutDay[] | undefined,
  index: number,
): boolean => {
  if (!Array.isArray(days) || index < 0 || index >= days.length) return false;
  return countSessionsForWeekday(days, days[index].name) < 2;
};

/** True when this day's weekday has 2+ sessions, so removing this one still leaves the weekday intact. */
export const canRemoveSessionDay = (
  days: WorkoutDay[] | undefined,
  index: number,
): boolean => {
  if (!Array.isArray(days) || index < 0 || index >= days.length) return false;
  return countSessionsForWeekday(days, days[index].name) >= 2;
};

const makeUniqueSuffix = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Duplicate a weekday slot into an AM & PM pair.
 * - Existing slot becomes AM (or stays PM if it was somehow already PM).
 * - New slot is inserted right next to it as PM (or AM), with a fresh unique day.id.
 * - By default (`copyExercises = true`), exercises (with fresh unique IDs), focus, and custom title are copied.
 * - If `copyExercises = false`, the new session starts empty so the user can build a separate workout.
 */
export const duplicateDayForAmPm = (
  days: WorkoutDay[],
  index: number,
  options?: { copyExercises?: boolean; idSuffix?: string },
): { days: WorkoutDay[]; newDayId: string | null } => {
  if (!canDuplicateDayForAmPm(days, index)) {
    return { days, newDayId: null };
  }

  const copyExercises = options?.copyExercises !== false;
  const suffix = options?.idSuffix || makeUniqueSuffix();
  const source = days[index];

  const existingSession: WorkoutSession = source.session === 'PM' ? 'PM' : 'AM';
  const newSession: WorkoutSession = existingSession === 'AM' ? 'PM' : 'AM';
  const newDayId = `${source.id}-${newSession.toLowerCase()}-${suffix}`;

  const updatedSource: WorkoutDay = {
    ...source,
    session: existingSession,
  };

  const copiedExercises = copyExercises
    ? source.exercises.map((ex, i) => ({
        ...ex,
        id: `ex-${suffix}-${i}`,
      }))
    : [];

  const newDay: WorkoutDay = {
    id: newDayId,
    name: source.name,
    session: newSession,
    ...(copyExercises && hasCustomTitle(source) ? { title: source.title } : {}),
    focus: copyExercises ? source.focus : `${newSession} Workout`,
    exercises: copiedExercises,
  };

  const next = [...days];
  next[index] = updatedSource;
  if (newSession === 'PM') {
    next.splice(index + 1, 0, newDay);
  } else {
    next.splice(index, 0, newDay);
  }

  return { days: next, newDayId };
};

/**
 * Remove one session from a weekday that has AM & PM sessions.
 * Clears the `session` tag on the remaining lone session so it returns to a normal single day.
 */
export const removeSessionDay = (days: WorkoutDay[], index: number): WorkoutDay[] => {
  if (!canRemoveSessionDay(days, index)) return days;
  const target = days[index];
  const remaining = days.filter((_, i) => i !== index);
  const siblingsLeft = countSessionsForWeekday(remaining, target.name);

  if (siblingsLeft === 1) {
    return remaining.map(d => {
      if (!sameWeekday(d, target)) return d;
      const { session: _oldSession, ...rest } = d;
      return rest;
    });
  }

  return remaining;
};

/**
 * Swap the workouts in two day slots. Everything about the workout (exercises,
 * muscle groups, custom name, id) moves; each slot keeps its weekday label and AM/PM tag,
 * so Thursday's workout moved to Wednesday AM shows up under "Wednesday · AM".
 */
export const swapDays = (days: WorkoutDay[], from: number, to: number): WorkoutDay[] => {
  if (from === to || from < 0 || to < 0 || from >= days.length || to >= days.length) return days;
  const next = [...days];
  const a = days[from];
  const b = days[to];
  const putInSlot = (workout: WorkoutDay, slot: WorkoutDay): WorkoutDay => {
    const { session: _ws, ...workoutBase } = workout;
    return slot.session
      ? { ...workoutBase, name: slot.name, session: slot.session }
      : { ...workoutBase, name: slot.name };
  };
  next[to] = putInSlot(a, b);
  next[from] = putInSlot(b, a);
  return next;
};

/** Set (or clear, with an empty string) a day's custom name. */
export const renameDay = (day: WorkoutDay, title: string): WorkoutDay => {
  const trimmed = title.trim();
  const { title: _old, ...rest } = day;
  return trimmed && trimmed !== day.name ? { ...rest, title: trimmed } : rest;
};

/**
 * True if the specific workout session has a completion log on `todayKey` (local YYYY-MM-DD).
 * Falls back to matching any log on `todayKey` only when today has a single session (backward compatibility).
 */
export const isSessionCompletedOnDate = (
  day: WorkoutDay | null | undefined,
  logs: WorkoutLog[] | undefined,
  sessionsCountForDay: number,
  targetDateKey: string = dateKey(),
): boolean => {
  if (!day) return false;
  const dayLogs = (logs || []).filter(
    l => l && l.completed !== false && l.date && dateKey(new Date(l.date)) === targetDateKey,
  );
  if (dayLogs.some(l => l.dayId === day.id)) return true;
  if (sessionsCountForDay <= 1 && dayLogs.length > 0) return true;
  return false;
};

/**
 * Choose the best default session to highlight on the Home screen when today has AM & PM workouts:
 * - If AM is done and PM is not, pick PM.
 * - If PM is done and AM is not, pick AM.
 * - If neither is done (or both are done), pick PM from noon onward, otherwise AM.
 */
export const pickDefaultTodaySession = (
  sessions: WorkoutDay[],
  logs: WorkoutLog[] | undefined,
  now: Date = new Date(),
): WorkoutDay | null => {
  if (!sessions || sessions.length === 0) return null;
  if (sessions.length === 1) return sessions[0];

  const today = dateKey(now);
  const am = sessions.find(s => s.session === 'AM') || sessions[0];
  const pm = sessions.find(s => s.session === 'PM') || sessions[1];
  const amDone = isSessionCompletedOnDate(am, logs, sessions.length, today);
  const pmDone = isSessionCompletedOnDate(pm, logs, sessions.length, today);

  if (amDone && !pmDone) return pm;
  if (!amDone && pmDone) return am;
  return now.getHours() >= 12 ? pm : am;
};
