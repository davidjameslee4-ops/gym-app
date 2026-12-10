import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Platform,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/src/contexts/ThemeContext';
import { storage } from '@/src/utils/storage';
import { WorkoutProgram, WorkoutDay, Exercise } from '@/src/types/workout';
import { DEFAULT_WORKOUT_PROGRAM } from '@/src/constants/defaultWorkout';
import { useFocusEffect } from 'expo-router';
import ExercisePicker from '@/src/components/ExercisePicker';
import {
  dayTitle,
  hasCustomTitle,
  dayWeekdayIndex,
  daySessionLabel,
  canDuplicateDayForAmPm,
  canRemoveSessionDay,
  duplicateDayForAmPm,
  removeSessionDay,
  swapDays,
  renameDay,
} from '@/src/utils/dayTools';
import {
  exerciseKey,
  findLinkedWeight,
  joinDayNames,
  linkWeightAcrossDays,
  linkedWeightMessage,
} from '@/src/utils/linkedWeights';
import {
  Completions,
  completionId,
  dateKeyForDayIndex,
  isCompleted,
  loadCompletions,
  resetCompletions,
  toggleCompletion,
} from '@/src/utils/exerciseCompletion';

export default function ScheduleScreen() {
  const { colors } = useTheme();
  const [programs, setPrograms] = useState<WorkoutProgram[]>([]);
  const [activeProgram, setActiveProgram] = useState<WorkoutProgram | null>(null);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  const [showProgramModal, setShowProgramModal] = useState(false);
  const [showExerciseModal, setShowExerciseModal] = useState(false);
  const [selectedDay, setSelectedDay] = useState<WorkoutDay | null>(null);
  const [editingExercise, setEditingExercise] = useState<Exercise | null>(null);
  const [editingFocusDayId, setEditingFocusDayId] = useState<string | null>(null);
  const [focusInput, setFocusInput] = useState('');
  // Exercise currently selected for reordering (tap an exercise to select it)
  const [movingExerciseId, setMovingExerciseId] = useState<string | null>(null);
  // Exercises ticked off as done, per calendar date
  const [completions, setCompletions] = useState<Completions>({});
  // Day menu ("⋯" on a day header): which day slot it's open for, and which view
  const [dayMenuIndex, setDayMenuIndex] = useState<number | null>(null);
  const [dayMenuMode, setDayMenuMode] = useState<'menu' | 'move' | 'rename'>('menu');
  const [renameInput, setRenameInput] = useState('');
  const todayIndex = (new Date().getDay() + 6) % 7;
  
  // Form states
  const [programName, setProgramName] = useState('');
  const [exerciseName, setExerciseName] = useState('');
  const [exerciseSets, setExerciseSets] = useState('3');
  const [exerciseReps, setExerciseReps] = useState('10-12');
  const [exerciseWeight, setExerciseWeight] = useState('');
  const [exerciseNotes, setExerciseNotes] = useState('');
  // True once the weight field was typed in (so picking an exercise doesn't overwrite it)
  const [weightTouched, setWeightTouched] = useState(false);
  // Confirmation after a linked weight change ("also updated on Saturday")
  const [linkNote, setLinkNote] = useState<string | null>(null);
  const linkNoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (linkNoteTimer.current) clearTimeout(linkNoteTimer.current);
  }, []);

  const showLinkNote = (message: string) => {
    if (linkNoteTimer.current) clearTimeout(linkNoteTimer.current);
    setLinkNote(message);
    linkNoteTimer.current = setTimeout(() => setLinkNote(null), 4500);
  };

  useFocusEffect(
    React.useCallback(() => {
      loadPrograms();
    }, [])
  );

  useEffect(() => {
    loadPrograms();
  }, []);

  const loadPrograms = async () => {
    loadCompletions().then(setCompletions);
    let savedPrograms = await storage.getItem('workoutPrograms', null) as WorkoutProgram[] | null;
    
    if (!savedPrograms || savedPrograms.length === 0) {
      savedPrograms = [DEFAULT_WORKOUT_PROGRAM];
      await storage.setItem('workoutPrograms', savedPrograms);
    }
    
    setPrograms(savedPrograms);
    const active = savedPrograms.find(p => p.isActive) || savedPrograms[0];
    setActiveProgram(active);
  };

  const savePrograms = async (updatedPrograms: WorkoutProgram[]) => {
    await storage.setItem('workoutPrograms', updatedPrograms);
    setPrograms(updatedPrograms);
    const active = updatedPrograms.find(p => p.isActive) || updatedPrograms[0];
    setActiveProgram(active);
  };

  const handleAddProgram = async () => {
    if (!programName.trim()) {
      Alert.alert('Error', 'Please enter a program name');
      return;
    }

    const newProgram: WorkoutProgram = {
      id: `program-${Date.now()}`,
      name: programName,
      isActive: false,
      createdAt: new Date().toISOString(),
      days: [
        { id: `day-${Date.now()}-0`, name: 'Day 1', focus: 'Full Body', exercises: [] },
      ],
    };

    const updatedPrograms = [...programs, newProgram];
    await savePrograms(updatedPrograms);
    setProgramName('');
    setShowProgramModal(false);
  };

  const handleSwitchProgram = async (programId: string) => {
    const updatedPrograms = programs.map(p => ({
      ...p,
      isActive: p.id === programId,
    }));
    await savePrograms(updatedPrograms);
  };

  const handleDeleteProgram = async (programId: string) => {
    if (programs.length === 1) {
      Alert.alert('Error', 'Cannot delete the last program');
      return;
    }

    Alert.alert(
      'Delete Program',
      'Are you sure you want to delete this program?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const updatedPrograms = programs.filter(p => p.id !== programId);
            if (updatedPrograms.length > 0 && activeProgram?.id === programId) {
              updatedPrograms[0].isActive = true;
            }
            await savePrograms(updatedPrograms);
          },
        },
      ]
    );
  };

  const handleDuplicateProgram = async (program: WorkoutProgram) => {
    const newProgram: WorkoutProgram = {
      ...program,
      id: `program-${Date.now()}`,
      name: `${program.name} (Copy)`,
      isActive: false,
      createdAt: new Date().toISOString(),
    };
    const updatedPrograms = [...programs, newProgram];
    await savePrograms(updatedPrograms);
  };

  const handleAddExercise = async () => {
    if (!exerciseName.trim() || !selectedDay) return;

    const parsedWeight = exerciseWeight.trim() ? parseFloat(exerciseWeight.replace(',', '.')) : NaN;
    const weight = Number.isNaN(parsedWeight) ? undefined : parsedWeight;
    const newExercise: Exercise = {
      id: editingExercise ? editingExercise.id : `exercise-${Date.now()}`,
      name: exerciseName,
      sets: parseInt(exerciseSets) || 3,
      reps: exerciseReps,
      weight,
      notes: exerciseNotes,
    };
    // Linked weights: a new weight for this exercise is copied to the same exercise
    // on every other day. Only when the weight was actually set/changed in this save,
    // so old data stays as it is until he edits it.
    const shouldLink =
      weight !== undefined &&
      (!editingExercise ||
        editingExercise.weight !== weight ||
        exerciseKey(editingExercise.name) !== exerciseKey(exerciseName));
    let linkedDays: string[] = [];

    const updatedPrograms = programs.map(p => {
      if (p.id === activeProgram?.id) {
        return {
          ...p,
          days: p.days.map(d => {
            if (d.id === selectedDay.id) {
              return {
                ...d,
                exercises: editingExercise
                  ? d.exercises.map(e => e.id === editingExercise.id ? { ...newExercise, id: e.id } : e)
                  : [...d.exercises, newExercise],
              };
            }
            return d;
          }),
        };
      }
      return p;
    }).map(p => {
      if (p.id !== activeProgram?.id || !shouldLink) return p;
      const linked = linkWeightAcrossDays(p.days, newExercise.name, weight, newExercise.id);
      linkedDays = linked.updatedDays;
      return linked.updatedDays.length ? { ...p, days: linked.days } : p;
    });

    await savePrograms(updatedPrograms);
    resetExerciseForm();
    if (linkedDays.length && weight !== undefined) {
      showLinkNote(linkedWeightMessage(newExercise.name, weight, linkedDays));
    }
  };

  // Picking an exercise for a new entry pre-fills the weight it already has on other days.
  const handlePickExercise = (name: string) => {
    setExerciseName(name);
    if (!editingExercise && !weightTouched && activeProgram) {
      const found = findLinkedWeight(activeProgram.days, name);
      setExerciseWeight(found ? String(found.weight) : '');
    }
  };

  // Other days that have the exercise currently in the form (for the "linked" hint).
  const linkedDayNames = (() => {
    if (!activeProgram || !showExerciseModal) return [] as string[];
    const key = exerciseKey(exerciseName);
    if (!key) return [] as string[];
    const names: string[] = [];
    activeProgram.days.forEach(d => {
      d.exercises.forEach(e => {
        if (e.id === editingExercise?.id || exerciseKey(e.name) !== key) return;
        const label = daySessionLabel(d);
        if (!names.includes(label)) names.push(label);
      });
    });
    return names;
  })();

  const handleToggleDone = async (dayIndex: number, dayId: string, exerciseId: string) => {
    const updated = await toggleCompletion(dateKeyForDayIndex(dayIndex), completionId(dayId, exerciseId));
    setCompletions(updated);
  };

  const handleResetDone = async (dayIndex: number, day: WorkoutDay) => {
    const updated = await resetCompletions(
      dateKeyForDayIndex(dayIndex),
      day.exercises.map(e => completionId(day.id, e.id))
    );
    setCompletions(updated);
  };

  const handleDeleteExercise = async (dayId: string, exerciseId: string) => {
    Alert.alert(
      'Delete Exercise',
      'Are you sure you want to delete this exercise?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const updatedPrograms = programs.map(p => {
              if (p.id === activeProgram?.id) {
                return {
                  ...p,
                  days: p.days.map(d => {
                    if (d.id === dayId) {
                      return {
                        ...d,
                        exercises: d.exercises.filter(e => e.id !== exerciseId),
                      };
                    }
                    return d;
                  }),
                };
              }
              return p;
            });
            await savePrograms(updatedPrograms);
          },
        },
      ]
    );
  };

  const openDayMenu = (index: number) => {
    setDayMenuIndex(index);
    setDayMenuMode('menu');
    setRenameInput('');
  };

  const closeDayMenu = () => {
    setDayMenuIndex(null);
    setDayMenuMode('menu');
    setRenameInput('');
  };

  // Swap the workouts in two day slots (exercises, muscle groups and custom name move;
  // the weekday labels stay put), so nothing is lost.
  const handleMoveDay = async (from: number, to: number) => {
    if (!activeProgram) return;
    const movedId = activeProgram.days[from]?.id;
    const updatedPrograms = programs.map(p =>
      p.id === activeProgram.id ? { ...p, days: swapDays(p.days, from, to) } : p
    );
    await savePrograms(updatedPrograms);
    setMovingExerciseId(null);
    setEditingFocusDayId(null);
    if (movedId) setExpandedDay(movedId);
    closeDayMenu();
  };

  const handleRenameDay = async (index: number, title: string) => {
    if (!activeProgram) return;
    const updatedPrograms = programs.map(p =>
      p.id === activeProgram.id
        ? { ...p, days: p.days.map((d, i) => (i === index ? renameDay(d, title) : d)) }
        : p
    );
    await savePrograms(updatedPrograms);
    closeDayMenu();
  };

  const handleDuplicateDay = async (index: number, copyExercises: boolean) => {
    if (!activeProgram) return;
    const result = duplicateDayForAmPm(activeProgram.days, index, { copyExercises });
    if (!result.newDayId) return;
    const updatedPrograms = programs.map(p =>
      p.id === activeProgram.id ? { ...p, days: result.days } : p
    );
    await savePrograms(updatedPrograms);
    setExpandedDay(result.newDayId);
    closeDayMenu();
  };

  const handleRemoveSession = (index: number) => {
    if (!activeProgram) return;
    const target = activeProgram.days[index];
    if (!target || !canRemoveSessionDay(activeProgram.days, index)) return;
    const label = daySessionLabel(target);
    Alert.alert(
      'Remove Workout Session',
      `Remove ${label}? Your other ${target.name} session will stay intact.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            const updatedPrograms = programs.map(p =>
              p.id === activeProgram.id ? { ...p, days: removeSessionDay(p.days, index) } : p
            );
            await savePrograms(updatedPrograms);
            if (expandedDay === target.id) setExpandedDay(null);
            closeDayMenu();
          },
        },
      ]
    );
  };

  const handleMoveExercise = async (dayId: string, exerciseId: string, direction: 'up' | 'down' | 'top' | 'bottom') => {
    const updatedPrograms = programs.map(p => {
      if (p.id !== activeProgram?.id) return p;
      return {
        ...p,
        days: p.days.map(d => {
          if (d.id !== dayId) return d;
          const from = d.exercises.findIndex(e => e.id === exerciseId);
          if (from === -1) return d;
          const last = d.exercises.length - 1;
          let to = from;
          if (direction === 'up') to = Math.max(0, from - 1);
          if (direction === 'down') to = Math.min(last, from + 1);
          if (direction === 'top') to = 0;
          if (direction === 'bottom') to = last;
          if (to === from) return d;
          const exercises = [...d.exercises];
          const [moved] = exercises.splice(from, 1);
          exercises.splice(to, 0, moved);
          return { ...d, exercises };
        }),
      };
    });
    await savePrograms(updatedPrograms);
  };

  const resetExerciseForm = () => {
    setExerciseName('');
    setExerciseSets('3');
    setExerciseReps('10-12');
    setExerciseWeight('');
    setExerciseNotes('');
    setWeightTouched(false);
    setEditingExercise(null);
    setShowExerciseModal(false);
  };

  const openEditExercise = (day: WorkoutDay, exercise: Exercise) => {
    setSelectedDay(day);
    setEditingExercise(exercise);
    setExerciseName(exercise.name);
    setExerciseSets(exercise.sets.toString());
    setExerciseReps(exercise.reps);
    setExerciseWeight(exercise.weight?.toString() || '');
    setExerciseNotes(exercise.notes || '');
    setWeightTouched(false);
    setShowExerciseModal(true);
  };

  const startEditingFocus = (day: WorkoutDay) => {
    setEditingFocusDayId(day.id);
    setFocusInput(day.focus || '');
  };

  const cancelEditingFocus = () => {
    setEditingFocusDayId(null);
    setFocusInput('');
  };

  const saveFocus = async (dayId: string) => {
    const trimmed = focusInput.trim();
    if (!trimmed) {
      Alert.alert('Invalid Input', 'Muscle groups cannot be empty. Enter a value or cancel.');
      return;
    }

    const updatedPrograms = programs.map(p => {
      if (p.id === activeProgram?.id) {
        return {
          ...p,
          days: p.days.map(d => (d.id === dayId ? { ...d, focus: trimmed } : d)),
        };
      }
      return p;
    });

    await savePrograms(updatedPrograms);
    setEditingFocusDayId(null);
    setFocusInput('');
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Schedule</Text>
        <TouchableOpacity
          testID="schedule-add-program-button"
          style={[styles.addButton, { backgroundColor: colors.primary }]}
          onPress={() => setShowProgramModal(true)}
        >
          <Ionicons name="add" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* Program Selector */}
      <View style={[styles.programSelector, { backgroundColor: colors.surface }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.programList}>
          {programs.map(program => (
            <TouchableOpacity
              key={program.id}
              style={[
                styles.programChip,
                { borderColor: colors.border },
                program.isActive && { backgroundColor: colors.primary, borderColor: colors.primary },
              ]}
              onPress={() => handleSwitchProgram(program.id)}
              onLongPress={() => {
                Alert.alert(
                  program.name,
                  'Choose an action',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Duplicate', onPress: () => handleDuplicateProgram(program) },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => handleDeleteProgram(program.id),
                    },
                  ]
                );
              }}
            >
              <Text
                style={[
                  styles.programChipText,
                  { color: colors.text },
                  program.isActive && { color: '#FFFFFF' },
                ]}
              >
                {program.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Workout Days */}
      <ScrollView style={styles.daysContainer}>
        {activeProgram?.days.map((day, index) => {
          const wdIndex = dayWeekdayIndex(day, index);
          const isToday = wdIndex === todayIndex;
          const dayDate = dateKeyForDayIndex(wdIndex >= 0 ? wdIndex : index);
          const isDone = (exerciseId: string) => isCompleted(completions, dayDate, completionId(day.id, exerciseId));
          const doneCount = day.exercises.filter(e => isDone(e.id)).length;
          const allDone = day.exercises.length > 0 && doneCount === day.exercises.length;
          const isAm = day.session === 'AM';
          const isPm = day.session === 'PM';
          const sessionColor = isAm ? '#D97706' : isPm ? '#6366F1' : colors.primary;
          return (
          <View key={day.id} testID={`day-card-${day.id}`} style={[styles.dayCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <TouchableOpacity
              style={styles.dayHeader}
              onPress={() => editingFocusDayId === day.id ? undefined : setExpandedDay(expandedDay === day.id ? null : day.id)}
              activeOpacity={editingFocusDayId === day.id ? 1 : 0.7}
            >
              <View style={styles.dayHeaderLeft}>
                <View style={[styles.dayNumber, { backgroundColor: sessionColor }]}>
                  {day.session ? (
                    <Ionicons name={isAm ? 'sunny' : 'moon'} size={18} color="#FFFFFF" />
                  ) : (
                    <Text style={styles.dayNumberText}>{wdIndex >= 0 ? wdIndex + 1 : index + 1}</Text>
                  )}
                </View>
                <View style={styles.dayHeaderTextWrap}>
                  {(hasCustomTitle(day) || isToday || Boolean(day.session)) && (
                    <View style={styles.weekdayRow}>
                      {hasCustomTitle(day) && (
                        <Text testID={`day-weekday-${index}`} style={[styles.weekdayLabel, { color: colors.primary }]}>
                          {day.name.toUpperCase()}
                        </Text>
                      )}
                      {day.session && (
                        <View
                          testID={`day-session-badge-${index}`}
                          style={[
                            styles.sessionBadge,
                            { backgroundColor: sessionColor + '22', borderColor: sessionColor },
                          ]}
                        >
                          <Text style={[styles.sessionBadgeText, { color: sessionColor }]}>
                            {day.session}
                          </Text>
                        </View>
                      )}
                      {isToday && (
                        <View style={[styles.todayBadge, { backgroundColor: colors.primary + '25', borderColor: colors.primary }]}>
                          <Text style={[styles.todayBadgeText, { color: colors.primary }]}>TODAY</Text>
                        </View>
                      )}
                    </View>
                  )}
                  <Text testID={`day-title-${index}`} style={[styles.dayName, { color: colors.text }]}>{dayTitle(day)}</Text>
                  {editingFocusDayId === day.id ? (
                    <View style={styles.focusEditRow}>
                      <TextInput
                        testID={`focus-input-${day.id}`}
                        style={[
                          styles.focusInput,
                          {
                            backgroundColor: colors.background,
                            color: colors.text,
                            borderColor: colors.primary,
                          },
                        ]}
                        value={focusInput}
                        onChangeText={setFocusInput}
                        placeholder="e.g., Chest + Triceps"
                        placeholderTextColor={colors.textSecondary}
                        autoFocus
                        onSubmitEditing={() => saveFocus(day.id)}
                        returnKeyType="done"
                      />
                      <TouchableOpacity
                        testID={`focus-save-${day.id}`}
                        style={[styles.focusIconButton, { backgroundColor: colors.success }]}
                        onPress={() => saveFocus(day.id)}
                      >
                        <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        testID={`focus-cancel-${day.id}`}
                        style={[styles.focusIconButton, { backgroundColor: colors.error }]}
                        onPress={cancelEditingFocus}
                      >
                        <Ionicons name="close" size={18} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity
                      testID={`focus-edit-${day.id}`}
                      style={styles.focusDisplayRow}
                      onPress={() => startEditingFocus(day)}
                      activeOpacity={0.6}
                    >
                      <Text
                        style={[
                          styles.dayFocus,
                          {
                            color: day.focus ? colors.textSecondary : colors.textSecondary,
                            fontStyle: day.focus ? 'normal' : 'italic',
                          },
                        ]}
                      >
                        {day.focus || 'No muscle groups assigned'}
                      </Text>
                      <Ionicons
                        name="pencil"
                        size={14}
                        color={colors.primary}
                        style={styles.focusEditIcon}
                      />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
              {editingFocusDayId !== day.id && (
                <View style={styles.dayHeaderRight}>
                  {doneCount > 0 ? (
                    <View style={styles.doneCountRow}>
                      <Ionicons
                        name={allDone ? 'checkmark-circle' : 'checkmark-circle-outline'}
                        size={16}
                        color={colors.primary}
                      />
                      <Text
                        testID={`done-count-${day.id}`}
                        style={[styles.exerciseCount, { color: allDone ? colors.primary : colors.textSecondary }]}
                      >
                        {doneCount}/{day.exercises.length} done
                      </Text>
                    </View>
                  ) : (
                    <Text style={[styles.exerciseCount, { color: colors.textSecondary }]}>
                      {day.exercises.length} exercises
                    </Text>
                  )}
                  <TouchableOpacity
                    testID={`day-menu-${index}`}
                    accessibilityLabel={`Move or rename ${dayTitle(day)}`}
                    style={[styles.dayMenuButton, { borderColor: colors.border }]}
                    onPress={() => openDayMenu(index)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="ellipsis-horizontal" size={18} color={colors.text} />
                  </TouchableOpacity>
                  <Ionicons
                    name={expandedDay === day.id ? 'chevron-up' : 'chevron-down'}
                    size={22}
                    color={colors.textSecondary}
                  />
                </View>
              )}
            </TouchableOpacity>

            {expandedDay === day.id && (
              <View style={styles.dayContent}>
                {day.exercises.length > 0 && (
                  <View style={styles.hintRow}>
                    <Text style={[styles.reorderHint, styles.hintText, { color: colors.textSecondary }]}>
                      {day.exercises.length > 1
                        ? 'Tick the circle when done · tap an exercise to move it'
                        : 'Tick the circle when done'}
                    </Text>
                    {doneCount > 0 && (
                      <TouchableOpacity
                        testID={`done-reset-${day.id}`}
                        onPress={() => handleResetDone(wdIndex >= 0 ? wdIndex : index, day)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={[styles.resetText, { color: colors.primary }]}>Reset ticks</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
                {day.exercises.map((exercise, idx) => {
                  const isMoving = movingExerciseId === exercise.id;
                  const isFirst = idx === 0;
                  const isLast = idx === day.exercises.length - 1;
                  const done = isDone(exercise.id);
                  return (
                  <TouchableOpacity
                    key={exercise.id}
                    testID={`exercise-card-${exercise.id}`}
                    activeOpacity={0.7}
                    onPress={() => setMovingExerciseId(isMoving ? null : exercise.id)}
                    style={[
                      styles.exerciseCard,
                      { borderTopColor: colors.border },
                      isMoving && {
                        borderColor: colors.primary,
                        backgroundColor: colors.primary + '1A',
                        ...styles.exerciseCardSelected,
                      },
                    ]}
                  >
                    <View style={styles.exerciseHeader}>
                      <TouchableOpacity
                        testID={`done-toggle-${exercise.id}`}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: done }}
                        accessibilityLabel={done ? `Mark ${exercise.name} as not done` : `Mark ${exercise.name} as done`}
                        onPress={() => handleToggleDone(wdIndex >= 0 ? wdIndex : index, day.id, exercise.id)}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
                        style={styles.doneToggle}
                      >
                        <Ionicons
                          name={done ? 'checkmark-circle' : 'ellipse-outline'}
                          size={28}
                          color={done ? colors.primary : colors.textSecondary}
                        />
                      </TouchableOpacity>
                      <Text style={[styles.exerciseNumber, { color: colors.primary }, done && styles.doneFaded]}>#{idx + 1}</Text>
                      <Text
                        style={[
                          styles.exerciseNameText,
                          { color: colors.text },
                          done && { ...styles.doneFaded, textDecorationLine: 'line-through' },
                        ]}
                      >
                        {exercise.name}
                      </Text>
                      {isMoving && (
                        <View style={styles.moveButtons}>
                          {([
                            { dir: 'top', icon: 'play-skip-back', disabled: isFirst, rotate: true },
                            { dir: 'up', icon: 'arrow-up', disabled: isFirst, rotate: false },
                            { dir: 'down', icon: 'arrow-down', disabled: isLast, rotate: false },
                            { dir: 'bottom', icon: 'play-skip-forward', disabled: isLast, rotate: true },
                          ] as const).map(btn => (
                            <TouchableOpacity
                              key={btn.dir}
                              testID={`move-${btn.dir}-${exercise.id}`}
                              accessibilityLabel={`Move ${btn.dir}`}
                              disabled={btn.disabled}
                              onPress={() => handleMoveExercise(day.id, exercise.id, btn.dir)}
                              style={[
                                styles.moveButton,
                                { backgroundColor: btn.disabled ? colors.border : colors.primary },
                              ]}
                            >
                              <Ionicons
                                name={btn.icon}
                                size={18}
                                color="#FFFFFF"
                                style={btn.rotate ? { transform: [{ rotate: '90deg' }] } : undefined}
                              />
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </View>
                    <Text style={[styles.exerciseDetails, { color: colors.textSecondary }]}>
                      {exercise.sets} sets × {exercise.reps}{/min|sec/i.test(exercise.reps) ? '' : ' reps'}
                      {exercise.weight && ` @ ${exercise.weight}kg`}
                    </Text>
                    {exercise.notes && (
                      <Text style={[styles.exerciseNotes, { color: colors.textSecondary }]}>
                        Note: {exercise.notes}
                      </Text>
                    )}
                    <View style={styles.exerciseActions}>
                      <TouchableOpacity
                        style={[styles.actionButton, { backgroundColor: colors.primary }]}
                        onPress={() => openEditExercise(day, exercise)}
                      >
                        <Ionicons name="create-outline" size={16} color="#FFFFFF" />
                        <Text style={styles.actionButtonText}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.actionButton, { backgroundColor: colors.error }]}
                        onPress={() => handleDeleteExercise(day.id, exercise.id)}
                      >
                        <Ionicons name="trash-outline" size={16} color="#FFFFFF" />
                        <Text style={styles.actionButtonText}>Delete</Text>
                      </TouchableOpacity>
                      {isMoving && (
                        <TouchableOpacity
                          testID={`move-done-${exercise.id}`}
                          style={[styles.actionButton, { backgroundColor: colors.success }]}
                          onPress={() => setMovingExerciseId(null)}
                        >
                          <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                          <Text style={styles.actionButtonText}>Done</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </TouchableOpacity>
                  );
                })}

                <TouchableOpacity
                  style={[styles.addExerciseButton, { borderColor: colors.primary }]}
                  onPress={() => {
                    setSelectedDay(day);
                    setShowExerciseModal(true);
                  }}
                >
                  <Ionicons name="add-circle-outline" size={24} color={colors.primary} />
                  <Text style={[styles.addExerciseText, { color: colors.primary }]}>Add Exercise</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
          );
        })}
      </ScrollView>

      {/* Day menu: move / rename a day */}
      <Modal visible={dayMenuIndex !== null} transparent animationType="fade" onRequestClose={closeDayMenu}>
        <View style={styles.modalOverlay}>
          <View testID="day-menu-sheet" style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            {(() => {
              const menuDay = activeProgram && dayMenuIndex !== null ? activeProgram.days[dayMenuIndex] : null;
              if (!menuDay || dayMenuIndex === null || !activeProgram) return null;
              if (dayMenuMode === 'rename') {
                return (
                  <>
                    <Text style={[styles.modalTitle, { color: colors.text }]}>Rename {daySessionLabel(menuDay)}</Text>
                    <Text style={[styles.dayMenuHint, { color: colors.textSecondary }]}>
                      Give this workout a name, e.g. Leg day or Push. {daySessionLabel(menuDay)} still shows above it.
                    </Text>
                    <TextInput
                      testID="day-rename-input"
                      style={[styles.input, { backgroundColor: colors.background, color: colors.text, borderColor: colors.primary }]}
                      placeholder={menuDay.name}
                      placeholderTextColor={colors.textSecondary}
                      value={renameInput}
                      onChangeText={setRenameInput}
                      autoFocus
                      maxLength={40}
                      returnKeyType="done"
                      onSubmitEditing={() => handleRenameDay(dayMenuIndex, renameInput)}
                    />
                    {hasCustomTitle(menuDay) && (
                      <TouchableOpacity
                        testID="day-rename-clear"
                        style={styles.dayMenuLink}
                        onPress={() => handleRenameDay(dayMenuIndex, '')}
                      >
                        <Text style={[styles.dayMenuLinkText, { color: colors.textSecondary }]}>
                          Remove custom name (show "{menuDay.name}")
                        </Text>
                      </TouchableOpacity>
                    )}
                    <View style={styles.modalActions}>
                      <TouchableOpacity
                        style={[styles.modalButton, { backgroundColor: colors.border }]}
                        onPress={() => setDayMenuMode('menu')}
                      >
                        <Text style={[styles.modalButtonText, { color: colors.text }]}>Back</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        testID="day-rename-save"
                        style={[styles.modalButton, { backgroundColor: colors.primary }]}
                        onPress={() => handleRenameDay(dayMenuIndex, renameInput)}
                      >
                        <Text style={[styles.modalButtonText, { color: '#FFFFFF' }]}>Save</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                );
              }
              if (dayMenuMode === 'move') {
                return (
                  <>
                    <Text style={[styles.modalTitle, { color: colors.text }]}>Move {dayTitle(menuDay)} to…</Text>
                    <Text style={[styles.dayMenuHint, { color: colors.textSecondary }]}>
                      The two days swap, so no exercises are lost.
                    </Text>
                    <ScrollView style={styles.dayMoveList}>
                      {activeProgram.days.map((d, i) =>
                        i === dayMenuIndex ? null : (
                          <TouchableOpacity
                            key={d.id}
                            testID={`day-move-to-${i}`}
                            style={[styles.dayMoveOption, { borderColor: colors.border, backgroundColor: colors.background }]}
                            onPress={() => handleMoveDay(dayMenuIndex, i)}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.dayMoveName, { color: colors.text }]}>
                                {daySessionLabel(d)}{dayWeekdayIndex(d, i) === todayIndex ? '  · today' : ''}
                              </Text>
                              <Text style={[styles.dayMoveSub, { color: colors.textSecondary }]} numberOfLines={1}>
                                Now: {hasCustomTitle(d) ? `${d.title} · ` : ''}{d.focus || 'Rest'} ({d.exercises.length})
                              </Text>
                            </View>
                            <Ionicons name="swap-vertical" size={20} color={colors.primary} />
                          </TouchableOpacity>
                        )
                      )}
                    </ScrollView>
                    <View style={styles.modalActions}>
                      <TouchableOpacity
                        style={[styles.modalButton, { backgroundColor: colors.border }]}
                        onPress={() => setDayMenuMode('menu')}
                      >
                        <Text style={[styles.modalButtonText, { color: colors.text }]}>Back</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                );
              }
              const canDup = canDuplicateDayForAmPm(activeProgram.days, dayMenuIndex);
              const canRem = canRemoveSessionDay(activeProgram.days, dayMenuIndex);
              return (
                <>
                  <Text style={[styles.modalTitle, { color: colors.text }]}>{dayTitle(menuDay)}</Text>
                  {(hasCustomTitle(menuDay) || Boolean(menuDay.session)) && (
                    <Text style={[styles.dayMenuHint, { color: colors.textSecondary }]}>
                      {daySessionLabel(menuDay)}
                    </Text>
                  )}
                  {canDup && (
                    <>
                      <TouchableOpacity
                        testID="day-menu-duplicate-ampm"
                        style={[styles.dayMenuAction, { borderColor: colors.primary, backgroundColor: colors.primary + '12' }]}
                        onPress={() => handleDuplicateDay(dayMenuIndex, true)}
                      >
                        <Ionicons name="copy-outline" size={22} color={colors.primary} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.dayMenuActionText, { color: colors.text }]}>Duplicate for AM / PM</Text>
                          <Text style={[styles.dayMoveSub, { color: colors.textSecondary }]}>
                            Splits into AM & PM with exercises copied
                          </Text>
                        </View>
                      </TouchableOpacity>
                      <TouchableOpacity
                        testID="day-menu-add-blank-pm"
                        style={[styles.dayMenuAction, { borderColor: colors.border, backgroundColor: colors.background }]}
                        onPress={() => handleDuplicateDay(dayMenuIndex, false)}
                      >
                        <Ionicons name="moon-outline" size={22} color={colors.primary} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.dayMenuActionText, { color: colors.text }]}>Add blank PM workout</Text>
                          <Text style={[styles.dayMoveSub, { color: colors.textSecondary }]}>
                            Keep this as AM, start PM empty
                          </Text>
                        </View>
                      </TouchableOpacity>
                    </>
                  )}
                  <TouchableOpacity
                    testID="day-menu-move"
                    style={[styles.dayMenuAction, { borderColor: colors.border, backgroundColor: colors.background }]}
                    onPress={() => setDayMenuMode('move')}
                  >
                    <Ionicons name="swap-vertical" size={22} color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.dayMenuActionText, { color: colors.text }]}>Move to another day</Text>
                      <Text style={[styles.dayMoveSub, { color: colors.textSecondary }]}>Swaps the two slots</Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="day-menu-rename"
                    style={[styles.dayMenuAction, { borderColor: colors.border, backgroundColor: colors.background }]}
                    onPress={() => {
                      setRenameInput(hasCustomTitle(menuDay) ? menuDay.title || '' : '');
                      setDayMenuMode('rename');
                    }}
                  >
                    <Ionicons name="create-outline" size={22} color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.dayMenuActionText, { color: colors.text }]}>Rename</Text>
                      <Text style={[styles.dayMoveSub, { color: colors.textSecondary }]}>e.g. Leg day, Push</Text>
                    </View>
                  </TouchableOpacity>
                  {canRem && (
                    <TouchableOpacity
                      testID="day-menu-remove-session"
                      style={[styles.dayMenuAction, { borderColor: colors.error + '60', backgroundColor: colors.error + '10' }]}
                      onPress={() => handleRemoveSession(dayMenuIndex)}
                    >
                      <Ionicons name="trash-outline" size={22} color={colors.error} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.dayMenuActionText, { color: colors.error }]}>
                          Remove {menuDay.session || 'extra'} session
                        </Text>
                        <Text style={[styles.dayMoveSub, { color: colors.textSecondary }]}>
                          Back to a single {menuDay.name} workout
                        </Text>
                      </View>
                    </TouchableOpacity>
                  )}
                  <View style={styles.modalActions}>
                    <TouchableOpacity
                      testID="day-menu-close"
                      style={[styles.modalButton, { backgroundColor: colors.border }]}
                      onPress={closeDayMenu}
                    >
                      <Text style={[styles.modalButtonText, { color: colors.text }]}>Close</Text>
                    </TouchableOpacity>
                  </View>
                </>
              );
            })()}
          </View>
        </View>
      </Modal>

      {/* Add Program Modal */}
      <Modal visible={showProgramModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>New Program</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
              placeholder="Program Name"
              placeholderTextColor={colors.textSecondary}
              value={programName}
              onChangeText={setProgramName}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.border }]}
                onPress={() => {
                  setProgramName('');
                  setShowProgramModal(false);
                }}
              >
                <Text style={[styles.modalButtonText, { color: colors.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.primary }]}
                onPress={handleAddProgram}
              >
                <Text style={[styles.modalButtonText, { color: '#FFFFFF' }]}>Create</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add/Edit Exercise Modal */}
      <Modal visible={showExerciseModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingExercise ? 'Edit Exercise' : 'Add Exercise'}
            </Text>
            <ScrollView>
              <ExercisePicker value={exerciseName} onChange={handlePickExercise} />
              <View style={styles.inputRow}>
                <TextInput
                  style={[styles.inputHalf, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                  placeholder="Sets"
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="numeric"
                  value={exerciseSets}
                  onChangeText={setExerciseSets}
                />
                <TextInput
                  style={[styles.inputHalf, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                  placeholder="Reps (e.g., 10-12)"
                  placeholderTextColor={colors.textSecondary}
                  value={exerciseReps}
                  onChangeText={setExerciseReps}
                />
              </View>
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                testID="exercise-weight-input"
                placeholder="Weight in kg (optional)"
                placeholderTextColor={colors.textSecondary}
                keyboardType="decimal-pad"
                value={exerciseWeight}
                onChangeText={text => {
                  setExerciseWeight(text);
                  setWeightTouched(true);
                }}
              />
              {linkedDayNames.length > 0 && (
                <View testID="linked-weight-hint" style={styles.linkHint}>
                  <Ionicons name="link" size={14} color={colors.primary} />
                  <Text style={[styles.linkHintText, { color: colors.textSecondary }]}>
                    Weight linked with {joinDayNames(linkedDayNames)}. A new weight updates there too.
                  </Text>
                </View>
              )}
              <TextInput
                style={[styles.input, styles.textArea, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                placeholder="Notes (optional)"
                placeholderTextColor={colors.textSecondary}
                multiline
                numberOfLines={3}
                value={exerciseNotes}
                onChangeText={setExerciseNotes}
              />
            </ScrollView>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.border }]}
                onPress={resetExerciseForm}
              >
                <Text style={[styles.modalButtonText, { color: colors.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.primary }]}
                onPress={handleAddExercise}
              >
                <Text style={[styles.modalButtonText, { color: '#FFFFFF' }]}>
                  {editingExercise ? 'Update' : 'Add'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {linkNote && (
        <View pointerEvents="none" style={styles.linkToastWrap}>
          <View
            testID="linked-weight-toast"
            style={[styles.linkToast, { backgroundColor: colors.surface, borderColor: colors.primary }]}
          >
            <Ionicons name="link" size={18} color={colors.primary} />
            <Text style={[styles.linkToastText, { color: colors.text }]}>{linkNote}</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 60 : 40,
    paddingBottom: 16,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  addButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  programSelector: {
    paddingVertical: 12,
  },
  programList: {
    paddingHorizontal: 16,
    gap: 8,
  },
  programChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  programChipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  daysContainer: {
    flex: 1,
    padding: 16,
  },
  dayCard: {
    marginBottom: 16,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  dayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
  },
  dayHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginRight: 8,
  },
  weekdayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  weekdayLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  todayBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
    borderWidth: 1,
  },
  todayBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  sessionBadge: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 8,
    borderWidth: 1,
  },
  sessionBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  dayMenuButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayMenuHint: {
    fontSize: 14,
    marginTop: -8,
    marginBottom: 16,
  },
  dayMenuAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  dayMenuActionText: {
    fontSize: 16,
    fontWeight: '600',
  },
  dayMenuLink: {
    paddingVertical: 6,
    marginBottom: 6,
  },
  dayMenuLinkText: {
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  dayMoveList: {
    maxHeight: 380,
  },
  dayMoveOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  dayMoveName: {
    fontSize: 16,
    fontWeight: '600',
  },
  dayMoveSub: {
    fontSize: 12,
    marginTop: 2,
  },
  dayNumber: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumberText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  dayName: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  dayHeaderTextWrap: {
    flex: 1,
  },
  dayFocus: {
    fontSize: 13,
    marginTop: 2,
  },
  focusDisplayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    paddingVertical: 4,
    gap: 6,
  },
  focusEditIcon: {
    opacity: 0.8,
  },
  focusEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 6,
  },
  focusInput: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 13,
    minWidth: 0,
  },
  focusIconButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  exerciseCount: {
    fontSize: 13,
  },
  doneCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  doneToggle: {
    marginRight: 8,
  },
  doneFaded: {
    opacity: 0.45,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  hintText: {
    flex: 1,
  },
  resetText: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  dayContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  exerciseCard: {
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  exerciseCardSelected: {
    borderWidth: 2,
    borderRadius: 10,
    paddingHorizontal: 10,
    marginVertical: 4,
  },
  reorderHint: {
    fontSize: 12,
    fontStyle: 'italic',
    marginBottom: 6,
  },
  moveButtons: {
    flexDirection: 'row',
    gap: 6,
    marginLeft: 8,
  },
  moveButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  exerciseNumber: {
    fontSize: 12,
    fontWeight: 'bold',
    marginRight: 8,
  },
  exerciseNameText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
  },
  exerciseDetails: {
    fontSize: 14,
    marginBottom: 4,
  },
  exerciseNotes: {
    fontSize: 13,
    fontStyle: 'italic',
    marginBottom: 8,
  },
  exerciseActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  addExerciseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginTop: 12,
    borderRadius: 8,
    borderWidth: 2,
    borderStyle: 'dashed',
    gap: 8,
  },
  addExerciseText: {
    fontSize: 15,
    fontWeight: '600',
  },
  linkHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: -6,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  linkHintText: {
    fontSize: 13,
    flex: 1,
  },
  linkToastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 20,
    alignItems: 'center',
  },
  linkToast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1.5,
    maxWidth: 480,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  linkToastText: {
    fontSize: 15,
    fontWeight: '600',
    flexShrink: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 16,
    padding: 24,
    maxHeight: '80%',
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    marginBottom: 12,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 12,
  },
  inputHalf: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    marginBottom: 12,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  modalButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
  },
});
