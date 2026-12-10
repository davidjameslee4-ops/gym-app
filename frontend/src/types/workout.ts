export interface Exercise {
  id: string;
  name: string;
  sets: number;
  reps: string;
  weight?: number;
  notes?: string;
}

export type WorkoutSession = 'AM' | 'PM';

export interface WorkoutDay {
  id: string;
  /** Weekday / slot label (e.g. "Monday"). Stays with the slot when days are moved. */
  name: string;
  /** Optional AM/PM session tag when a weekday is split into two workouts. */
  session?: WorkoutSession;
  /** Optional custom name for the workout (e.g. "Leg day"). Travels with the workout. */
  title?: string;
  focus: string;
  exercises: Exercise[];
}

export interface WorkoutProgram {
  id: string;
  name: string;
  days: WorkoutDay[];
  isActive: boolean;
  createdAt: string;
}

export interface WorkoutLog {
  id: string;
  date: string;
  programId: string;
  dayId: string;
  dayName: string;
  focus: string;
  exercises: {
    exerciseId: string;
    name: string;
    sets: number;
    reps: string;
    weight?: number;
    notes?: string;
  }[];
  completed: boolean;
  /** Added by "Fill in past history" rather than tapped on the day. Removable on its own. */
  backfilled?: boolean;
}

export interface UserProfile {
  name: string;
  age?: number;
  height?: number;
  currentWeight: number;
  goalWeight: number;
  profilePicture?: string;
  weightUnit: 'kg' | 'lbs';
  gender?: 'male' | 'female';
  activityLevel?: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
}

export interface WeightEntry {
  id: string;
  date: string;
  weight: number;
}

/** Body measurements in cm. Every value is optional: an entry holds only what was typed. */
export interface BodyMeasurementValues {
  chest?: number;
  waist?: number;
  hips?: number;
  neck?: number;
  arm?: number;
  thigh?: number;
}

export interface BodyMeasurementEntry {
  id: string;
  date: string;
  values: BodyMeasurementValues;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  weightUnit: 'kg' | 'lbs';
  timerDuration: number;
}
