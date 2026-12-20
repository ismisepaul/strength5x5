import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Barbell, ListChecks, Gear, Play,
  Question,
  CaretRight,
  SlidersHorizontal, ChartLineUp
} from '@phosphor-icons/react';
import BarMark from './components/BarMark';

import { useTranslation } from 'react-i18next';
import i18n from './i18n/index.js';
import { INITIAL_WEIGHTS, STORAGE_KEY, SCHEMA_VERSION, EXPECTED_WEIGHT_KEYS, MAX_IMPORT_SIZE, ACTIVE_WORKOUT_KEY, MADCOW_DAYS, MADCOW_ONRAMP_WEEKS, MADCOW_DEFAULT_INTERVAL, REST_WARNING_SECONDS, REST_PRESETS, CUSTOM_REST_MAX } from './constants';
import { calculateBest1RM, calculateSetDurations, normalizeProgram, targetReps, normalizePreset, normalizePreferredRest, normalizeMcTop, normalizeMcWeek, normalizeMcInterval, normalizeMcPress, normalizeMcNextDay, normalizeMcPending, normalizeMcSeeded, applyMcTopToWeights, evaluateMadcowOutcome, roundWeight, formatClock, restElapsedFromTimer, rawRestElapsedFromTimer } from './utils';
import { clampMcTop, reviseWorkoutTopSet } from './madcow';
import { switchProgramState } from './programSwitch';
import { evaluateWorkoutOutcome, getStartDeloadPrompt } from './progression';
import { hydrateFromBackup, readBackupFile, readStrongliftsFile } from './backup';
import { getProgram } from './programs';
import { localDateKey } from './utils/chartData';
import { useLoadSaved, useSyncStorage, useStorageSync } from './hooks/useLocalStorage';
import { useMadcowState } from './state/useMadcowState';
import { useSettings } from './state/useSettings';
import { useTimer } from './hooks/useTimer';
import { useWakeLock } from './hooks/useWakeLock';
import RestTimer from './components/RestTimer';
import RepPicker from './components/RepPicker';
import ProgramScreen from './screens/ProgramScreen';
import ExerciseGuideSheet from './components/ExerciseGuideSheet';
import StatsScreen from './screens/StatsScreen';
import SettingsScreen from './screens/SettingsScreen';
import LogScreen from './screens/LogScreen';
import TrainScreen from './screens/TrainScreen';
import Toast from './components/Toast';
import { useToast } from './hooks/useToast';
import { useGoogleDrive } from './hooks/useGoogleDrive';
import { createChime } from './audio/chime';
import StaleBackupModal from './components/modals/StaleBackupModal';
import DiscardWorkoutModal from './components/modals/DiscardWorkoutModal';
import CSVImportModal from './components/modals/CSVImportModal';
import RestoreBackupModal from './components/modals/RestoreBackupModal';
import HelpSheet from './components/modals/HelpSheet';
import ResumeWorkoutModal from './components/modals/ResumeWorkoutModal';
import FailureDeloadModal from './components/modals/FailureDeloadModal';
import LongBreakDeloadModal from './components/modals/LongBreakDeloadModal';
import SyncConflictModal from './components/modals/SyncConflictModal';
import WorkoutPickerSheet from './components/modals/WorkoutPickerSheet';
import CompletionSummaryModal from './components/modals/CompletionSummaryModal';
import EditEntryModal from './components/modals/EditEntryModal';
import DeleteEntryConfirmSheet from './components/modals/DeleteEntryConfirmSheet';

const LONG_BREAK_DELOAD_KEY = 'strength5x5_long_break_deload_for_date';

// The presets a rest is already past *without* the lifter having counted through them:
// the marker moved under them (the Settings interval was retargeted mid-rest) or they
// went by while the app was closed. Neither is a moment to chime for, so they're stamped
// as already sounded rather than left for the effect below to fire as a burst.
const presetsAlreadyPassed = (marker, raw) => new Set(REST_PRESETS.filter(p => p > marker && p <= raw));

const App = () => {
  const { t } = useTranslation();
  const saved = useLoadSaved();
  const { toasts, showToast, dismiss: dismissToast } = useToast();

  const [weights, setWeights] = useState(saved.weights ?? INITIAL_WEIGHTS);
  const [program, setProgram] = useState(() => normalizeProgram(saved.program));
  const [history, setHistory] = useState(Array.isArray(saved.history) ? saved.history : []);
  const [currentWorkoutType, setCurrentWorkoutType] = useState(saved.nextType ?? 'A');
  const [preset, setPreset] = useState(() => normalizePreset(saved.preset));
  const {
    mcTop, setMcTop, mcWeek, setMcWeek, mcInterval, setMcInterval,
    mcPress, setMcPress, mcNextDay, setMcNextDay, mcPending, setMcPending,
    mcSeeded, setMcSeeded,
    hydrate: hydrateMadcow,
  } = useMadcowState(saved);
  const {
    isDark, setIsDark, localBackup, setLocalBackup, preferredRest, setPreferredRest,
    soundEnabled, setSoundEnabled, vibrationEnabled, setVibrationEnabled,
    restWarningEnabled, setRestWarningEnabled, logGrouping, setLogGrouping,
  } = useSettings(saved);

  const [activeTab, setActiveTab] = useState('workout');
  const [isWorkoutActive, setIsWorkoutActive] = useState(false);
  const [currentWorkout, setCurrentWorkout] = useState(null);
  const [showRestorePrompt, setShowRestorePrompt] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [deloadAlert, setDeloadAlert] = useState(null);
  const [deloadPercent, setDeloadPercent] = useState(10);
  const [pendingFailureDeloads, setPendingFailureDeloads] = useState(null);
  const [isExerciseComplete, setIsExerciseComplete] = useState(false);
  const [pendingCSVImport, setPendingCSVImport] = useState(null);
  const [statsView, setStatsView] = useState(null);
  const [editingEntry, setEditingEntry] = useState(null);
  const [deletingEntry, setDeletingEntry] = useState(null);
  const [expandedGroups, setExpandedGroups] = useState({});
  const [expandedLogEntry, setExpandedLogEntry] = useState(null);
  const [expandedBarSetup, setExpandedBarSetup] = useState({});
  // The live workout's warm-up ticks (see TrainScreen's ActiveWorkout). Presentation only:
  // kept here so switching tabs mid-warm-up doesn't lose them, keyed by the session's
  // startedAt so a new workout starts clean, and never written into the workout itself.
  const [warmup, setWarmup] = useState({ key: null, done: [], skipped: false });
  const [completionSummary, setCompletionSummary] = useState(null);
  const [showResumePrompt, setShowResumePrompt] = useState(() => !!saved.activeSession);
  const [pendingDriveRestore, setPendingDriveRestore] = useState(null);
  const [pendingLocalImport, setPendingLocalImport] = useState(null);
  const [connectSyncPrompt, setConnectSyncPrompt] = useState(null);
  const [longBreakDeloadForDate, setLongBreakDeloadForDate] = useState(() => localStorage.getItem(LONG_BREAK_DELOAD_KEY));
  const [repPicker, setRepPicker] = useState(null);
  const [programSheet, setProgramSheet] = useState(null); // { step: 'pick' | 'confirm', target }
  const [workoutPicker, setWorkoutPicker] = useState(false);
  const [guideLift, setGuideLift] = useState(null);

  const fileInputRef = useRef(null);
  const csvInputRef = useRef(null);
  const chimeRef = useRef(null);
  if (!chimeRef.current) chimeRef.current = createChime();
  // Whether the currently running rest's duration came straight from preferredRest --
  // Madcow's per-set restSeconds and the fixed 300s missed-rep rest don't, so a change
  // to the Settings interval mid-rest should only retarget the former. Set fresh every
  // time a rest actually starts (see applySetValue); stale values are harmless since
  // retargeting is also gated on a rest currently running.
  const restTracksPreferredRef = useRef(false);

  const gdrive = useGoogleDrive();

  useWakeLock();

  const timer = useTimer({
    onExpire: () => {
      if (soundEnabled) chimeRef.current.play();
      if (vibrationEnabled && navigator?.vibrate) { navigator.vibrate([200, 100, 200]); }
    }
  });

  // One quiet pip per second of the final five seconds of rest -- mirrors the
  // strip's flood in RestTimer.jsx, which derives the same window from
  // REST_WARNING_SECONDS.
  //
  // The two settings are read through a ref rather than listed as deps on purpose:
  // as deps they re-run the effect on any toggle, so flipping either switch mid-window
  // (the rest timer keeps running while you're on the Options tab) replayed the
  // current second's pip out of step with the countdown. Deps are the timer alone, and
  // timer.seconds is an integer that only changes once per second, so this fires
  // exactly once per second of the window. Same idiom as useTimer's onExpireRef.
  const pipSettingsRef = useRef({ soundEnabled, restWarningEnabled });
  pipSettingsRef.current = { soundEnabled, restWarningEnabled };

  useEffect(() => {
    const { soundEnabled: sound, restWarningEnabled: warn } = pipSettingsRef.current;
    if (!sound || !warn) return;
    if (!timer.isActive || timer.seconds <= 0 || timer.seconds > REST_WARNING_SECONDS) return;
    chimeRef.current.pip(REST_WARNING_SECONDS - timer.seconds);
  }, [timer.isActive, timer.seconds]);

  // The rest strip's track re-scales at each rest preset above the marker (1:30 -> 3:00
  // -> 5:00 -- see RestTimer.jsx), and each of those re-scales gets the same chime that
  // already marks reaching the marker itself, so a rest running long is never silently
  // past a checkpoint the strip just visibly jumped to. Presets at or below the marker
  // are covered by onExpire above; presetsChimedRef records which of the ones above it
  // have already sounded for the rest currently running, so each fires once. Reset at
  // the same call site as timer.start() (a genuinely new rest) and pre-seeded on resume
  // with whichever presets the raw elapsed time had already passed while the app was
  // closed, so reopening it can't replay a burst of catch-up chimes.
  const presetsChimedRef = useRef(new Set());
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    if (!timer.isActive && !timer.isExpired) return;
    const marker = Math.min(timer.duration || 0, CUSTOM_REST_MAX);
    const raw = rawRestElapsedFromTimer({ isActive: timer.isActive, isExpired: timer.isExpired, duration: timer.duration, seconds: timer.seconds, elapsed: timer.elapsed });
    for (const preset of REST_PRESETS) {
      if (preset <= marker || raw < preset || presetsChimedRef.current.has(preset)) continue;
      // Recorded whether or not it actually sounds. The checkpoint is passed either way,
      // and skipping the record while muted means turning sound back on mid-rest (the
      // timer keeps running while you're on the Options tab) replays every preset the
      // rest has already gone by, all at once.
      presetsChimedRef.current.add(preset);
      if (soundEnabledRef.current) chimeRef.current.play();
    }
  }, [timer.isActive, timer.isExpired, timer.duration, timer.seconds, timer.elapsed]);

  useSyncStorage({
    weights, program, history, nextType: currentWorkoutType,
    isDark, autoSave: localBackup, preferredRest, soundEnabled, vibrationEnabled, restWarningEnabled, logGrouping,
    preset, mcTop, mcWeek, mcInterval, mcPress, mcNextDay, mcPending, mcSeeded,
  });

  useStorageSync(STORAGE_KEY, (updated) => {
    if (updated.weights) setWeights(updated.weights);
    if (updated.program) setProgram(normalizeProgram(updated.program));
    if (Array.isArray(updated.history)) setHistory(updated.history);
    if (updated.isDark !== undefined) setIsDark(updated.isDark);
    if (updated.preset) setPreset(normalizePreset(updated.preset));
    hydrateMadcow(updated, weights);
  });

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    document.documentElement.style.setProperty('--app-page-bg', isDark ? '#141310' : '#f7f4ef');
  }, [isDark]);

  useEffect(() => {
    if (!currentWorkout || !isWorkoutActive) return;
    // isExpired (overtime/"Lift") is a normal, often long-lived rest state now, not just
    // a brief flash before a skip -- closing the app during it has to resume the same way
    // closing during isActive does, so it's persisted here too, not only while isActive.
    const resting = timer.isActive || timer.isExpired;
    const data = {
      session: currentWorkout,
      restTimerEndTime: timer.isActive
        ? Date.now() + timer.seconds * 1000
        // Work back to the wall-clock moment the marker passed, so resume() derives the
        // same offline overtime whether the app closed before or after that moment.
        : timer.isExpired ? Date.now() - timer.elapsed * 1000 : null,
      // RestTimer.jsx's marker sits at the original interval, not whatever's left of it,
      // so a resume has to hand the full duration back rather than just the remaining
      // time (which would otherwise be treated as a shorter interval).
      restTimerDuration: resting ? timer.duration : null,
      // Whether this rest follows the Settings interval has to survive the reload too --
      // it lives in a ref, which reinitialises to false, so without persisting it a
      // resumed ordinary rest would silently stop retargeting (see handleSetPreferredRest).
      restTracksPreferred: resting ? restTracksPreferredRef.current : false,
    };
    localStorage.setItem(ACTIVE_WORKOUT_KEY, JSON.stringify(data));
  }, [currentWorkout, isWorkoutActive, timer.isActive, timer.isExpired, timer.seconds, timer.elapsed]);

  // Madcow trains a ramp, not a flat weight, so anything that renders a single "current
  // weight" reads the top set instead. Kept derived rather than mirrored into `weights`
  // -- mirroring is what let a program switch overwrite the Standard weights (see
  // switchProgramState in programSwitch.js).
  const displayWeights = useMemo(
    () => getProgram(preset).ramped ? applyMcTopToWeights(weights, mcTop) : weights,
    [preset, weights, mcTop],
  );

  const big3Total = useMemo(() => (displayWeights?.squat || 0) + (displayWeights?.bench || 0) + (displayWeights?.deadlift || 0), [displayWeights]);

  const best1RMs = useMemo(() => {
    const result = {};
    for (const id of [...EXPECTED_WEIGHT_KEYS, 'incline']) {
      result[id] = calculateBest1RM(history, id);
    }
    return result;
  }, [history]);

  const historyDateSet = useMemo(() => new Set(history.map(s => s.date.slice(0, 10))), [history]);
  // Local calendar date, not UTC -- historyDateSet above stays UTC-keyed for
  // EditEntryModal's date-input comparisons, but "trained today" means today where the
  // lifter is, so it can't drift a day off local midnight the way a UTC slice would.
  const trainedToday = useMemo(() => {
    const todayKey = localDateKey(new Date());
    return history.some(s => localDateKey(s.date) === todayKey);
  }, [history]);

  const getAppState = useCallback(() => ({
    weights, program, history, nextType: currentWorkoutType, isDark, autoSave: localBackup, preferredRest, soundEnabled, vibrationEnabled, restWarningEnabled, logGrouping, language: i18n.language,
    preset, mcTop, mcWeek, mcInterval, mcPress, mcNextDay, mcPending, mcSeeded,
  }), [weights, program, history, currentWorkoutType, isDark, localBackup, preferredRest, soundEnabled, vibrationEnabled, restWarningEnabled, logGrouping, preset, mcTop, mcWeek, mcInterval, mcPress, mcNextDay, mcPending, mcSeeded]);

  const exportData = useCallback((targetHistory) => {
    const data = { app: 'Strength 5x5', version: SCHEMA_VERSION, ...getAppState(), history: targetHistory || history };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `strength5x5_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }, [getAppState, history]);

  // Same shape as exportData's payload -- just measured instead of downloaded, for the
  // Options "About" footer.
  const backupSizeBytes = useMemo(() => {
    const data = { app: 'Strength 5x5', version: SCHEMA_VERSION, ...getAppState() };
    return new Blob([JSON.stringify(data)]).size;
  }, [getAppState]);

  const saveToDriveQuietly = useCallback(async (state) => {
    if (!import.meta.env.VITE_GOOGLE_CLIENT_ID || !gdrive.hasEverConnected) return;
    const result = await gdrive.save(state);
    if (!result.success && result.error !== 'cancelled') {
      showToast(t('toast.driveSaveFailed'), 'error');
    }
  }, [gdrive, showToast, t]);


  const handleUpdateActiveWeight = useCallback((exIdx, nextWeight) => {
    setCurrentWorkout(prev => prev ? ({ ...prev, exercises: prev.exercises.map((e, i) => i !== exIdx ? e : ({ ...e, weight: Math.max(20, nextWeight) })) }) : null);
  }, []);

  // Madcow's in-workout weight control: unlike updateMcTop (Program tab, Train's idle
  // row), this only ever touches the one rung the user is about to lift, and never
  // persists to mcTop -- next week's programmed top is untouched by a same-session
  // nudge. See ExerciseCard's currentSetIndex for how that rung is chosen.
  const handleUpdateActiveSetWeight = useCallback((exIdx, setIdx, nextWeight) => {
    setCurrentWorkout(prev => {
      if (!prev) return prev;
      const ex = prev.exercises[exIdx];
      const floor = INITIAL_WEIGHTS[ex.id] ?? 20;
      const clamped = roundWeight(nextWeight, ex.increment, floor);
      return {
        ...prev,
        exercises: prev.exercises.map((e, i) => i !== exIdx ? e : ({
          ...e,
          setWeights: e.setWeights.map((w, j) => j === setIdx ? clamped : w),
        })),
      };
    });
  }, []);

  // Idle-screen input adjusts `weights` directly (there's no active workout yet),
  // floored at the empty 20kg bar rather than active-session's 0.
  const handleUpdateIdleWeight = useCallback((id, nextWeight) => {
    setWeights(prev => ({ ...prev, [id]: Math.max(20, nextWeight) }));
  }, []);

  // Shared by the short-press cycle and the long-press rep picker: given the current
  // logged value, resolveNext computes the next one, then this stamps setTimes and
  // drives the rest timer identically either way.
  const applySetValue = useCallback((exIdx, setIdx, resolveNext) => {
    // Logging a set is the tap that starts the rest that ends in a chime, so it is also
    // the last user gesture before the sound is due. iOS only lets a gesture unlock the
    // audio context, so spend this one on it -- but only when a sound is actually coming.
    // unlock() builds the context and claims an audio session, which is not something to
    // do behind the back of someone who turned sound off.
    if (soundEnabled) chimeRef.current.unlock();
    if (timer.isExpired) timer.reset();
    setCurrentWorkout(prev => {
      if (!prev) return prev;
      const ex = prev.exercises[exIdx];
      const currVal = ex.setsCompleted[setIdx];
      const target = targetReps(ex, setIdx);
      const nextVal = resolveNext(currVal, target);
      const isLastSet = setIdx === ex.setsCompleted.length - 1;
      // Stamp on first completion, clear when the set is cycled back to unlogged.
      // Rep adjustments in between keep the original time — the set finished when it finished.
      const stampChanged = currVal === null || nextVal === null;
      const nextStamp = currVal === null ? Date.now() : null;
      const nextWorkout = { ...prev, exercises: prev.exercises.map((e, i) => i !== exIdx ? e : ({
        ...e,
        setsCompleted: e.setsCompleted.map((r, j) => j === setIdx ? nextVal : r),
        setTimes: (e.setTimes ?? new Array(e.setsCompleted.length).fill(null)).map((at, j) => j === setIdx && stampChanged ? nextStamp : at),
      })) };

      if (nextVal !== null) {
        if (isLastSet) {
          timer.stop();
          const allDone = nextWorkout.exercises.every(e => e.setsCompleted.every(s => s !== null));
          setIsExerciseComplete(allDone ? 'workout' : true);
        } else {
          setIsExerciseComplete(false);
          const followsPreferred = !Array.isArray(ex.restSeconds) && nextVal === target;
          const req = Array.isArray(ex.restSeconds)
            ? (ex.restSeconds[setIdx + 1] ?? preferredRest)
            : (nextVal === target ? preferredRest : 300);
          restTracksPreferredRef.current = followsPreferred;
          presetsChimedRef.current = new Set();
          timer.start(req);
        }
      } else { timer.stop(); setIsExerciseComplete(false); }
      return nextWorkout;
    });
  }, [timer, preferredRest, soundEnabled]);

  const handleToggleSet = useCallback((exIdx, setIdx) => {
    // Short-press cycle: unlogged -> target -> target-1 -> ... -> 1 -> 0 -> unlogged.
    applySetValue(exIdx, setIdx, (currVal, target) => currVal === null ? target : currVal > 0 ? currVal - 1 : null);
  }, [applySetValue]);

  const handleOpenRepPicker = useCallback((exIdx, setIdx) => {
    const ex = currentWorkout?.exercises[exIdx];
    if (!ex) return;
    setRepPicker({ exIdx, setIdx, ex });
  }, [currentWorkout]);

  const handleSetReps = useCallback((value) => {
    if (!repPicker) return;
    applySetValue(repPicker.exIdx, repPicker.setIdx, () => value);
    setRepPicker(null);
  }, [repPicker, applySetValue]);

  const finishWorkout = useCallback(() => {
    const isMadcow = getProgram(preset).ramped;
    const savedWorkout = {
      ...currentWorkout,
      preset,
      duration: Date.now() - (currentWorkout.startedAt || Date.now()),
      exercises: calculateSetDurations(currentWorkout.exercises, currentWorkout.startedAt),
    };
    delete savedWorkout.startedAt;
    const newHistory = [savedWorkout, ...history];

    let nextWeights = weights;
    let nextType = currentWorkoutType;
    let nextMcTop = mcTop;
    let nextMcWeek = mcWeek;
    let nextMcNextDay = mcNextDay;
    let nextMcPending = mcPending;
    let progressions, pendingDeloads, summaryNextValues;

    if (isMadcow) {
      const outcome = evaluateMadcowOutcome(currentWorkout.type, currentWorkout.exercises, mcTop, mcWeek, mcPending, MADCOW_ONRAMP_WEEKS);
      nextMcTop = outcome.nextTop;
      nextMcWeek = outcome.nextWeek;
      nextMcPending = outcome.nextPending;
      nextMcNextDay = MADCOW_DAYS[(MADCOW_DAYS.indexOf(currentWorkout.type) + 1) % MADCOW_DAYS.length];
      progressions = outcome.progressions;
      pendingDeloads = [];
      summaryNextValues = outcome.projectedTop;
      setMcTop(nextMcTop); setMcWeek(nextMcWeek); setMcNextDay(nextMcNextDay); setMcPending(nextMcPending);
    } else {
      const outcome = evaluateWorkoutOutcome(currentWorkout, history, weights);
      nextWeights = outcome.nextWeights;
      nextType = currentWorkoutType === 'A' ? 'B' : 'A';
      progressions = outcome.progressions;
      pendingDeloads = outcome.pendingDeloads;
      summaryNextValues = nextWeights;
      setWeights(nextWeights); setCurrentWorkoutType(nextType);
    }

    setHistory(newHistory);
    setIsWorkoutActive(false); setCurrentWorkout(null);
    timer.reset(); setIsExerciseComplete(false);
    setCompletionSummary({ workout: savedWorkout, progressions, pendingDeloads, nextWeights: summaryNextValues });
    localStorage.removeItem(ACTIVE_WORKOUT_KEY);
    if (localBackup) exportData(newHistory);

    saveToDriveQuietly({
      weights: nextWeights, program, history: newHistory, nextType,
      isDark, autoSave: localBackup, preferredRest, soundEnabled, vibrationEnabled, restWarningEnabled, logGrouping,
      preset, mcTop: nextMcTop, mcWeek: nextMcWeek, mcInterval, mcPress, mcNextDay: nextMcNextDay, mcPending: nextMcPending, mcSeeded,
    });
  }, [currentWorkout, history, weights, program, localBackup, exportData, timer, currentWorkoutType, isDark, preferredRest, soundEnabled, vibrationEnabled, restWarningEnabled, logGrouping, saveToDriveQuietly, preset, mcTop, mcWeek, mcInterval, mcPress, mcNextDay, mcPending, mcSeeded]);

  const cancelWorkout = useCallback(() => {
    setIsWorkoutActive(false); setCurrentWorkout(null);
    timer.reset(); setIsExerciseComplete(false); setShowCancelModal(false);
    localStorage.removeItem(ACTIVE_WORKOUT_KEY);
  }, [timer]);

  const initializeWorkout = useCallback((workoutWeights) => {
    const prog = getProgram(preset);
    const day = getCurrentDay(prog.id);
    const exercises = prog.dayExercises(day, { program, weights: workoutWeights, mcTop, mcInterval, mcPress })
      .map(ex => ({ ...ex, setsCompleted: new Array(ex.sets).fill(null), setTimes: new Array(ex.sets).fill(null) }));
    setCurrentWorkout({ date: new Date().toISOString(), type: day, startedAt: Date.now(), exercises });
    setIsWorkoutActive(true); setActiveTab('workout'); setShowRestorePrompt(false); setIsExerciseComplete(false);
  }, [currentWorkoutType, program, preset, mcNextDay, mcTop, mcInterval, mcPress]);

  const startWorkout = useCallback((force = false) => {
    if (history.length === 0 && !force) { setShowRestorePrompt(true); return; }
    const prompt = getStartDeloadPrompt(history, weights, { longBreakDeloadForDate, preset });
    if (prompt?.type === 'longBreak') {
      setDeloadPercent(prompt.recommended);
      setDeloadAlert({ daysOff: prompt.daysOff, recommended: prompt.recommended, message: t('modals.deloadMessage', { days: prompt.daysOff }) });
      return;
    }
    if (prompt?.type === 'failure') {
      setDeloadPercent(10);
      setPendingFailureDeloads(prompt.pendingDeloads);
      return;
    }
    initializeWorkout(weights);
  }, [history, weights, initializeWorkout, longBreakDeloadForDate, preset, t]);

  // Switches the active program. weights (Standard's working weights) and Madcow's
  // mcTop/mcWeek/etc are two separate slices of state now -- see switchProgramState in
  // programSwitch.js for why: overwriting one with the other on every switch is what
  // used to erase Standard's weights and re-seed Madcow's on-ramp from scratch on
  // every trip.
  const switchProgram = useCallback((target) => {
    if (isWorkoutActive) cancelWorkout();
    const next = switchProgramState({ target, weights, mcTop, mcWeek, mcNextDay, mcPending, mcPress, mcSeeded });
    setWeights(next.weights);
    setMcTop(next.mcTop);
    setMcWeek(next.mcWeek);
    setMcNextDay(next.mcNextDay);
    setMcPending(next.mcPending);
    setMcSeeded(next.mcSeeded);
    setPreset(target);
    setProgramSheet(null);
  }, [weights, mcTop, mcWeek, mcNextDay, mcPending, mcPress, mcSeeded, isWorkoutActive, cancelWorkout]);

  // The one path every Madcow top-set edit goes through -- Program tab, Train's idle
  // row, and Train's active-workout card -- so mcTop and (if that lift is mid-session)
  // its live ramp never drift apart. Does not touch `weights`: Madcow's top set is
  // its own state now, independent of Standard's working weight (see switchProgram).
  const updateMcTop = useCallback((liftId, nextTop) => {
    const clamped = clampMcTop(liftId, nextTop);
    setMcTop(prev => ({ ...prev, [liftId]: clamped }));
    setCurrentWorkout(prev => reviseWorkoutTopSet(prev, liftId, clamped, mcInterval));
  }, [mcInterval]);

  const applyLocalImport = useCallback((d) => {
    hydrateFromBackup(d, {
      setWeights, setProgram, setHistory, setCurrentWorkoutType, setIsDark, setLocalBackup,
      setPreferredRest, setSoundEnabled, setVibrationEnabled, setRestWarningEnabled, setLogGrouping,
      setPreset, setMcTop, setMcWeek, setMcInterval, setMcPress, setMcNextDay, setMcPending, setMcSeeded,
    });
    setActiveTab('workout'); setShowRestorePrompt(false);
    setPendingLocalImport(null);
    showToast(t('toast.backupRestored'), 'success');
    saveToDriveQuietly({
      weights: d.weights, program: normalizeProgram(d.program), history: d.history, nextType: d.nextType || currentWorkoutType,
      isDark: d.isDark ?? true, autoSave: d.autoSave ?? false,
      // ?? not ||, matching hydrateFromBackup: an imported 0 is normalized to the floor
      // locally, so echoing the previous local value here would leave the Drive copy
      // disagreeing with the state that was just restored.
      preferredRest: normalizePreferredRest(d.preferredRest ?? preferredRest),
      soundEnabled: d.soundEnabled ?? soundEnabled,
      vibrationEnabled: d.vibrationEnabled ?? vibrationEnabled,
      restWarningEnabled: d.restWarningEnabled ?? restWarningEnabled,
      logGrouping: d.logGrouping || logGrouping,
      language: d.language || i18n.language,
      preset: normalizePreset(d.preset), mcTop: normalizeMcTop(d.mcTop, d.weights), mcWeek: normalizeMcWeek(d.mcWeek),
      mcInterval: normalizeMcInterval(d.mcInterval), mcPress: normalizeMcPress(d.mcPress), mcNextDay: normalizeMcNextDay(d.mcNextDay),
      mcPending: normalizeMcPending(d.mcPending), mcSeeded: normalizeMcSeeded(d.mcSeeded, d),
    });
  }, [currentWorkoutType, preferredRest, soundEnabled, vibrationEnabled, restWarningEnabled, logGrouping, saveToDriveQuietly, showToast, t]);

  const handleImport = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > MAX_IMPORT_SIZE) {
      console.warn('Import rejected: file exceeds 5MB limit');
      showToast(t('toast.fileTooLarge'), 'error');
      return;
    }
    readBackupFile(file).then((d) => {
      const importCount = d.history?.length || 0;
      const localCount = history.length;

      if (localCount > 0 && importCount < localCount) {
        const latestImport = d.history.reduce((latest, s) => {
          const dt = new Date(s.date);
          return dt > latest ? dt : latest;
        }, new Date(d.history[0].date));
        setPendingLocalImport({
          data: d,
          backupCount: importCount,
          backupDate: latestImport.toLocaleDateString(),
          localCount,
          lossCount: Math.max(0, localCount - importCount),
        });
        return;
      }

      applyLocalImport(d);
    }).catch((err) => {
      showToast(t('toast.' + (err.code === 'invalidBackup' ? 'invalidBackup' : 'couldNotRead')), 'error');
    });
    e.target.value = '';
  };

  const handleStrongliftsImport = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > MAX_IMPORT_SIZE) {
      console.warn('Import rejected: file exceeds 5MB limit');
      showToast(t('toast.fileTooLarge'), 'error');
      return;
    }
    readStrongliftsFile(file).then((result) => {
      setPendingCSVImport(result);
    }).catch((err) => {
      showToast(t('toast.' + (err.code === 'noValidWorkouts' ? 'noValidWorkouts' : 'couldNotReadCSV')), 'error');
    });
    e.target.value = '';
  };

  const applyCSVImport = useCallback(() => {
    if (!pendingCSVImport) return;
    const count = pendingCSVImport.history.length;
    setWeights(pendingCSVImport.weights);
    setHistory(pendingCSVImport.history);
    setCurrentWorkoutType(pendingCSVImport.nextType);
    setPendingCSVImport(null);
    setShowRestorePrompt(false);
    setActiveTab('workout');
    showToast(t('toast.importedWorkouts', { count }), 'success');
    saveToDriveQuietly({
      ...getAppState(),
      weights: pendingCSVImport.weights,
      history: pendingCSVImport.history,
      nextType: pendingCSVImport.nextType,
    });
  }, [pendingCSVImport, showToast, getAppState, saveToDriveQuietly]);

  const applyDriveRestore = useCallback((d) => {
    hydrateFromBackup(d, {
      setWeights, setProgram, setHistory, setCurrentWorkoutType, setIsDark, setLocalBackup,
      setPreferredRest, setSoundEnabled, setVibrationEnabled, setRestWarningEnabled, setLogGrouping,
      setPreset, setMcTop, setMcWeek, setMcInterval, setMcPress, setMcNextDay, setMcPending, setMcSeeded,
    });
    setActiveTab('workout');
    showToast(t('toast.restoredFromDrive'), 'success');
  }, [showToast, t]);

  const handleDriveSave = useCallback(async () => {
    const result = await gdrive.save(getAppState());
    if (result.success) {
      showToast(t('toast.savedToDrive'), 'success');
    } else if (result.error === 'fileTooLarge') {
      showToast(t('toast.driveFileTooLarge'), 'error');
    } else if (result.error !== 'cancelled') {
      showToast(t('toast.' + result.error), 'error');
    }
  }, [gdrive, getAppState, showToast, t]);

  const handleDriveRestore = useCallback(async () => {
    const result = await gdrive.restore(history);
    if (!result.success) {
      if (result.error !== 'cancelled') showToast(t('toast.' + result.error), 'error');
      return;
    }
    if (result.stale) {
      const backupCount = result.data.history?.length || 0;
      const localCount = history.length;
      setPendingDriveRestore({
        data: result.data,
        backupDate: result.cloudDate,
        localCount,
        backupCount,
        lossCount: Math.max(0, localCount - backupCount),
      });
    } else {
      applyDriveRestore(result.data);
    }
  }, [gdrive, history, applyDriveRestore, showToast, t]);

  const handleConnect = useCallback(async () => {
    const connected = await gdrive.connect();
    if (!connected) return;

    const backup = await gdrive.checkBackup();
    const hasLocal = history.length > 0;

    if (!backup.exists && !hasLocal) return;

    if (!backup.exists && hasLocal) {
      const result = await gdrive.save(getAppState());
      if (result.success) showToast(t('toast.driveAutoSaved'), 'success');
      return;
    }

    if (backup.exists && !hasLocal) {
      const result = await gdrive.restore(history);
      if (result.success) {
        applyDriveRestore(result.data);
        showToast(t('toast.driveAutoRestored'), 'success');
      }
      return;
    }

    const latestLocal = history.reduce((latest, s) => {
      const d = new Date(s.date);
      return d > latest ? d : latest;
    }, new Date(history[0].date));

    const result = await gdrive.restore(history);
    const driveCount = result.success ? (result.data.history?.length || 0) : 0;

    if (backup.modifiedTime > latestLocal || latestLocal > backup.modifiedTime) {
      setConnectSyncPrompt({
        driveData: result.success ? result.data : null,
        cloudDate: backup.modifiedTime.toLocaleDateString(),
        localDate: latestLocal.toLocaleDateString(),
        driveCount,
        localCount: history.length,
      });
    }
  }, [gdrive, history, getAppState, applyDriveRestore, showToast, t]);

  const handleManualLogSave = useCallback((overrides) => {
    const nextState = { ...getAppState(), ...overrides };
    saveToDriveQuietly(nextState);
  }, [getAppState, saveToDriveQuietly]);

  // Optimistic delete: history drops the session immediately (so every other reader --
  // Stats, Drive autosave -- sees the same single source of truth right away), and the
  // toast's Undo re-inserts the exact session back at its original index.
  const handleDeleteEntry = useCallback((index) => {
    const deletedSession = history[index];
    const newHistory = history.filter((_, i) => i !== index);
    setHistory(newHistory);
    setDeletingEntry(null);
    // Row identity in the Log is index-based, and indices shift once an earlier
    // session is removed -- collapse rather than risk a stale expansion.
    setExpandedLogEntry(null);
    showToast(t('toast.workoutDeleted'), 'success', undefined, {
      actionLabel: t('toast.undo'),
      onAction: () => {
        const restored = [...newHistory];
        restored.splice(index, 0, deletedSession);
        setHistory(restored);
        saveToDriveQuietly({ ...getAppState(), history: restored });
      },
    });
    saveToDriveQuietly({ ...getAppState(), history: newHistory });
  }, [history, setHistory, showToast, t, saveToDriveQuietly, getAppState]);

  const formatLastSaved = useCallback((date) => {
    if (!date) return null;
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    return isToday ? `Today, ${time}` : `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
  }, []);

  const liveWorkoutVisible = isWorkoutActive && currentWorkout && activeTab !== 'workout';
  const isMidWorkout = isWorkoutActive && activeTab === 'workout';
  const timerVisible = isMidWorkout;

  const handleTabClick = useCallback((tabId) => {
    setActiveTab(tabId);
  }, []);

  // The strip's button is only ever the "Dismiss" one now -- rest itself has nothing to
  // touch (see RestTimer.jsx), so the only tap left to handle is clearing the
  // exercise/workout-complete banner.
  const handleTimerSkip = useCallback(() => {
    timer.reset();
    setIsExerciseComplete(false);
  }, [timer]);

  // Settings' rest interval otherwise only takes effect on the *next* rest -- if one is
  // already running (and its duration actually came from preferredRest, see
  // applySetValue), retarget it live so dragging the stepper mid-rest visibly moves the
  // marker instead of waiting for the next set.
  const handleSetPreferredRest = useCallback((next) => {
    setPreferredRest(next);
    if (restTracksPreferredRef.current && (timer.isActive || timer.isExpired)) {
      // Dragging the interval moves the marker under a rest that's already running, so
      // presets can end up behind it without a second of real time passing -- dragging
      // 5:00 down to 0:30 at 4:00 elapsed puts both 1:30 and 3:00 behind the marker at
      // once. Re-seeded from the elapsed time the retarget is about to preserve, so the
      // drag itself is silent and only presets still ahead of it can sound.
      presetsChimedRef.current = presetsAlreadyPassed(
        Math.min(next, CUSTOM_REST_MAX),
        rawRestElapsedFromTimer({ isActive: timer.isActive, isExpired: timer.isExpired, duration: timer.duration, seconds: timer.seconds, elapsed: timer.elapsed }),
      );
      timer.retarget(next);
    }
  }, [timer, setPreferredRest]);

  const driveConfigured = !!import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const moodLabel = (day) => {
    const mood = getProgram(preset).dayMood(day);
    return mood ? t('program.madcow.mood' + mood.charAt(0).toUpperCase() + mood.slice(1)) : null;
  };
  // Where "today's workout" points for whichever program is active -- each program keeps
  // its own pointer (Standard flips A/B on finish, Madcow advances mcNextDay weekly).
  const getCurrentDay = (progId) => (progId === 'madcow' ? mcNextDay : currentWorkoutType);
  const setCurrentDay = (progId, day) => { if (progId === 'madcow') setMcNextDay(day); else setCurrentWorkoutType(day); };

  return (
    <div className={`h-viewport max-w-md mx-auto flex flex-col font-sans transition-colors duration-300 bg-ground text-ink`}>

      {!isMidWorkout && (
        <header className="flex-none header-safe px-5 pb-2.5 flex justify-between items-center">
          <div className="flex items-center gap-1.5">
            <BarMark size={21} className="text-accent" />
            <h1 className="font-display text-[17px] font-semibold tracking-[-0.02em]">
              {t('app.titleMain')} <span className="font-medium text-ink/40">{t('app.titleSuffix')}</span>
            </h1>
          </div>
          <button
            onClick={() => setShowHelp(true)}
            aria-label="How it works"
            className={`w-10 h-10 rounded-lg border flex items-center justify-center border-ink/26 text-ink`}
          ><Question size={18} /></button>
        </header>
      )}

      {timerVisible && (
        <RestTimer
          seconds={timer.seconds} total={timer.duration}
          isExerciseComplete={isExerciseComplete} isExpired={timer.isExpired} isActive={timer.isActive}
          onSkip={handleTimerSkip} elapsed={timer.elapsed}
          startedAt={currentWorkout?.startedAt}
          exercises={currentWorkout?.exercises}
        />
      )}

      <main className="flex-1 min-h-0 px-4 py-4 overflow-y-auto overscroll-contain">
        {activeTab === 'workout' && (
          <TrainScreen
            isWorkoutActive={isWorkoutActive} preset={preset} getCurrentDay={getCurrentDay}
            program={program} weights={weights} mcTop={mcTop} mcInterval={mcInterval} mcPress={mcPress} mcWeek={mcWeek}
            moodLabel={moodLabel} expandedBarSetup={expandedBarSetup} setExpandedBarSetup={setExpandedBarSetup}
            setWorkoutPicker={setWorkoutPicker} updateMcTop={updateMcTop} handleUpdateIdleWeight={handleUpdateIdleWeight}
            setGuideLift={setGuideLift} startWorkout={startWorkout} trainedToday={trainedToday} history={history}
            onGoToLog={() => setActiveTab('history')}
            currentWorkout={currentWorkout} handleToggleSet={handleToggleSet} handleOpenRepPicker={handleOpenRepPicker}
            handleUpdateActiveWeight={handleUpdateActiveWeight} handleUpdateActiveSetWeight={handleUpdateActiveSetWeight}
            finishWorkout={finishWorkout} setShowCancelModal={setShowCancelModal}
            holdSeconds={preferredRest} warmup={warmup} setWarmup={setWarmup}
          />
        )}

        {activeTab === 'history' && (
          <LogScreen
            history={history} preset={preset} program={program} weights={displayWeights}
            mcTop={mcTop} mcInterval={mcInterval} mcPress={mcPress}
            getCurrentDay={getCurrentDay} setEditingEntry={setEditingEntry} setDeletingEntry={setDeletingEntry}
            logGrouping={logGrouping} setLogGrouping={setLogGrouping}
            expandedGroups={expandedGroups} setExpandedGroups={setExpandedGroups}
            expandedLogEntry={expandedLogEntry} setExpandedLogEntry={setExpandedLogEntry}
          />
        )}

        {activeTab === 'progress' && (
          <StatsScreen
            history={history} statsView={statsView} setStatsView={setStatsView}
            weights={displayWeights} best1RMs={best1RMs} big3Total={big3Total}
            preset={preset} program={program} mcTop={mcTop} mcInterval={mcInterval} mcPress={mcPress}
          />
        )}

        {activeTab === 'program' && (
          <ProgramScreen
            isWorkoutActive={isWorkoutActive} preset={preset}
            program={program} onChangeProgram={setProgram} weights={weights} history={history}
            mcTop={mcTop} mcWeek={mcWeek} mcInterval={mcInterval} mcPress={mcPress} mcSeeded={mcSeeded}
            onUpdateMcTop={updateMcTop} onChangeMcInterval={setMcInterval} onChangeMcPress={setMcPress}
            onRecalculate={() => setMcInterval(MADCOW_DEFAULT_INTERVAL)}
            currentWorkoutType={currentWorkoutType} mcNextDay={mcNextDay}
            programSheet={programSheet} setProgramSheet={setProgramSheet} onSwitchProgram={switchProgram}
            onOpenGuide={setGuideLift}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsScreen
            preferredRest={preferredRest} setPreferredRest={handleSetPreferredRest}
            soundEnabled={soundEnabled} setSoundEnabled={setSoundEnabled}
            vibrationEnabled={vibrationEnabled} setVibrationEnabled={setVibrationEnabled}
            restWarningEnabled={restWarningEnabled} setRestWarningEnabled={setRestWarningEnabled}
            isDark={isDark} setIsDark={setIsDark}
            localBackup={localBackup} setLocalBackup={setLocalBackup}
            driveConfigured={driveConfigured} gdrive={gdrive}
            handleConnect={handleConnect} handleDriveSave={handleDriveSave}
            formatLastSaved={formatLastSaved} exportData={exportData}
            fileInputRef={fileInputRef} csvInputRef={csvInputRef}
            history={history} backupSizeBytes={backupSizeBytes}
          />
        )}
      </main>

      {liveWorkoutVisible && (() => {
        // Shares RestTimer.jsx's own restElapsedFromTimer so this bar's count-up clock
        // can't drift out of sync with what the Train tab's strip displays for the same
        // rest -- this bar used to compute its own separate stopwatch that reset to 0 at
        // the marker instead of continuing past it, which no longer matches the strip.
        const restElapsed = restElapsedFromTimer({
          isActive: timer.isActive, isExpired: timer.isExpired,
          duration: timer.duration, seconds: timer.seconds, elapsed: timer.elapsed,
        });
        const liveDetail = timer.isExpired
          ? t('liveWorkout.lifting', { time: formatClock(restElapsed * 1000) })
          : timer.isActive
            ? t('liveWorkout.resting', { time: formatClock(restElapsed * 1000) })
            : t('liveWorkout.activeWorkout');
        return (
          <div className="flex-none px-3 py-1.5">
            <button onClick={() => handleTabClick('workout')} className="w-full h-10 px-4 rounded-[9px] border border-accent bg-accent-900 text-accent-300 flex items-center justify-between">
              <span className="flex items-center gap-2 text-body tabular-nums">
                <Play size={13} weight="fill" />
                {liveDetail}
              </span>
              <span className="flex items-center gap-1 text-body">
                {t('liveWorkout.return')} <CaretRight size={12} />
              </span>
            </button>
          </div>
        );
      })()}

      <nav className={`flex-none border-t flex justify-between px-2 pt-1.5 nav-safe bg-surface-nav border-ink/14`}>
        {[
          { id: 'workout', label: t('tabs.train'), icon: Barbell },
          { id: 'program', label: t('tabs.program'), icon: SlidersHorizontal },
          { id: 'history', label: t('tabs.log'), icon: ListChecks },
          { id: 'progress', label: t('tabs.stats'), icon: ChartLineUp },
          { id: 'settings', label: t('tabs.options'), icon: Gear },
        ].map(tab => {
          const isActive = activeTab === tab.id;
          const colorClass = isActive ? 'text-accent-300' : ('text-ink/50');
          return (
            <button key={tab.id} onClick={() => handleTabClick(tab.id)} aria-label={tab.label} className={`flex-1 flex flex-col items-center gap-1 py-1.5 px-2.5 transition-all active:scale-95 ${colorClass}`}>
              <tab.icon size={23} weight={isActive ? 'fill' : 'regular'} />
              <span className="text-tab">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {showCancelModal && (
        <DiscardWorkoutModal
          onKeepLifting={() => setShowCancelModal(false)}
          onDiscard={cancelWorkout}
        />
      )}

      {deloadAlert && (
        <LongBreakDeloadModal
          deloadAlert={deloadAlert}
          deloadPercent={deloadPercent}
          onDeloadPercentChange={setDeloadPercent}
          weights={weights}
          onAccept={(newW) => {
            const lastWorkoutDate = history[0]?.date;
            if (lastWorkoutDate) {
              setLongBreakDeloadForDate(lastWorkoutDate);
              localStorage.setItem(LONG_BREAK_DELOAD_KEY, lastWorkoutDate);
            }
            setWeights(newW);
            initializeWorkout(newW);
            setDeloadAlert(null);
          }}
          onSkip={() => { initializeWorkout(weights); setDeloadAlert(null); }}
        />
      )}

      {showRestorePrompt && (
        <RestoreBackupModal
          driveConfigured={driveConfigured}
          onRestoreFile={() => fileInputRef.current?.click()}
          onConnectDrive={handleConnect}
          onImportCSV={() => csvInputRef.current?.click()}
          onSkip={() => startWorkout(true)}
        />
      )}

      {showResumePrompt && saved.activeSession && (
        <ResumeWorkoutModal
          activeSession={saved.activeSession}
          onResume={() => {
            const active = saved.activeSession;
            setCurrentWorkout(active.session);
            setIsWorkoutActive(true);
            setActiveTab('workout');
            if (active.restTimerEndTime) {
              // resume() covers both cases: still counting down, or run past its marker
              // while the app was closed (in which case the offline overtime is carried
              // over rather than the clock restarting at 0:00 with no marker).
              const remaining = Math.max(0, Math.ceil((active.restTimerEndTime - Date.now()) / 1000));
              const resumedDuration = active.restTimerDuration ?? remaining;
              const resumedMarker = Math.min(resumedDuration || 0, CUSTOM_REST_MAX);
              const overdue = Math.max(0, Math.floor((Date.now() - active.restTimerEndTime) / 1000));
              const resumedRaw = overdue > 0 ? resumedDuration + overdue : 0;
              // Same "no chime for a moment that already passed" rule as the marker itself
              // (see useTimer's resume()) -- seed with whatever presets the offline
              // overtime had already cleared so reopening the app doesn't replay them.
              presetsChimedRef.current = presetsAlreadyPassed(resumedMarker, resumedRaw);
              timer.resume(resumedDuration, active.restTimerEndTime);
              restTracksPreferredRef.current = active.restTracksPreferred ?? false;
            }
            setShowResumePrompt(false);
          }}
          onDiscard={() => {
            localStorage.removeItem(ACTIVE_WORKOUT_KEY);
            setShowResumePrompt(false);
          }}
        />
      )}

      {repPicker && (
        <RepPicker
          ex={repPicker.ex}
          setIdx={repPicker.setIdx}
          onSelect={handleSetReps}
          onClose={() => setRepPicker(null)}
        />
      )}

      {workoutPicker && (
        <WorkoutPickerSheet
          preset={preset}
          program={program}
          weights={weights}
          mcTop={mcTop}
          mcInterval={mcInterval}
          mcPress={mcPress}
          currentDay={getCurrentDay(getProgram(preset).id)}
          moodLabel={moodLabel}
          onSelectDay={(day) => { setCurrentDay(getProgram(preset).id, day); setWorkoutPicker(false); }}
          onClose={() => setWorkoutPicker(false)}
        />
      )}

      {pendingCSVImport && (
        <CSVImportModal
          pendingCSVImport={pendingCSVImport}
          onImport={applyCSVImport}
          onCancel={() => setPendingCSVImport(null)}
        />
      )}

      {editingEntry && (
        <EditEntryModal
          editingEntry={editingEntry}
          setEditingEntry={setEditingEntry}
          history={history}
          historyDateSet={historyDateSet}
          preset={preset}
          currentWorkoutType={currentWorkoutType}
          weights={weights}
          program={program}
          mcTop={mcTop}
          mcInterval={mcInterval}
          mcPress={mcPress}
          setWeights={setWeights}
          setCurrentWorkoutType={setCurrentWorkoutType}
          setHistory={setHistory}
          showToast={showToast}
          handleManualLogSave={handleManualLogSave}
        />
      )}

      {deletingEntry && (
        <DeleteEntryConfirmSheet
          session={deletingEntry.session}
          onKeep={() => setDeletingEntry(null)}
          onDelete={() => handleDeleteEntry(deletingEntry.index)}
        />
      )}

      {completionSummary && (
        <CompletionSummaryModal
          completionSummary={completionSummary}
          onDone={() => setCompletionSummary(null)}
        />
      )}

      {pendingFailureDeloads && (
        <FailureDeloadModal
          pendingFailureDeloads={pendingFailureDeloads}
          deloadPercent={deloadPercent}
          onDeloadPercentChange={setDeloadPercent}
          onConfirm={(previewDeloads) => {
            const updatedWeights = { ...weights };
            previewDeloads.forEach(d => { updatedWeights[d.id] = d.newWeight; });
            setWeights(updatedWeights);
            setPendingFailureDeloads(null);
            initializeWorkout(updatedWeights);
          }}
          onSkip={() => {
            setPendingFailureDeloads(null);
            initializeWorkout(weights);
          }}
        />
      )}

      {showHelp && (
        <HelpSheet
          preset={preset}
          onOpenProgram={() => { setShowHelp(false); setActiveTab('program'); }}
          onClose={() => setShowHelp(false)}
        />
      )}

      {guideLift && (
        <ExerciseGuideSheet liftId={guideLift} onClose={() => setGuideLift(null)} />
      )}

      {pendingDriveRestore && (
        <StaleBackupModal
          backupCount={pendingDriveRestore.backupCount}
          backupDate={pendingDriveRestore.backupDate}
          localCount={pendingDriveRestore.localCount}
          lossCount={pendingDriveRestore.lossCount}
          onRestoreAnyway={() => { applyDriveRestore(pendingDriveRestore.data); setPendingDriveRestore(null); }}
          onCancel={() => setPendingDriveRestore(null)}
        />
      )}

      {pendingLocalImport && (
        <StaleBackupModal
          backupCount={pendingLocalImport.backupCount}
          backupDate={pendingLocalImport.backupDate}
          localCount={pendingLocalImport.localCount}
          lossCount={pendingLocalImport.lossCount}
          onRestoreAnyway={() => applyLocalImport(pendingLocalImport.data)}
          onCancel={() => setPendingLocalImport(null)}
        />
      )}

      {connectSyncPrompt && (
        <SyncConflictModal
          connectSyncPrompt={connectSyncPrompt}
          onUseDriveData={async () => {
            if (connectSyncPrompt.driveData) {
              applyDriveRestore(connectSyncPrompt.driveData);
              showToast(t('toast.restoredFromDrive'), 'success');
            }
            setConnectSyncPrompt(null);
          }}
          onUseLocalData={async () => {
            const result = await gdrive.save(getAppState());
            if (result.success) showToast(t('toast.savedToDrive'), 'success');
            setConnectSyncPrompt(null);
          }}
          onCancel={() => setConnectSyncPrompt(null)}
        />
      )}

      <Toast toasts={toasts} dismiss={dismissToast} />
      <input type="file" ref={fileInputRef} onChange={handleImport} accept=".json" className="hidden" />
      <input type="file" ref={csvInputRef} onChange={handleStrongliftsImport} accept=".csv" className="hidden" />
    </div>
  );
};

export default App;
