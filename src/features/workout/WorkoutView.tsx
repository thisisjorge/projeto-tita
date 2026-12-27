import React, { Suspense, lazy, useState, useEffect, useTransition } from 'react';
import { builtinExerciseName } from '../../data/builtin-display.js';
import { HomeTrainingSummary } from './HomeTrainingSummary.js';
import { workoutErrorMessage } from '../../ui/workout-error.js';
import { AnchoredMenu } from '../../ui/components/AnchoredMenu.js';
import { Link } from 'react-router-dom';
import type { Routine } from '../../domain/entities/routine.js';
import { startRoutineWorkout } from '../../services/start-routine-workout.js';
import { ExerciseSubstitutionDialog } from './ExerciseSubstitutionDialog.js';
import { substitutionCatalogId } from '../../domain/workout/substitution.js';
import { Button, Dialog, StatusBanner } from '../../ui/components/index.js';
import { RoastBox } from '../share/RoastBox.js';
import { ShareWorkoutDialog } from '../share/ShareWorkoutDialog.js';
import { PlusIcon, UploadIcon } from '../../ui/components/icons.js';
import { formatSet } from '../../ui/set-format.js';
import { isTimedExercise } from '../../exercise-3d/media.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { useMedia } from '../../ui/use-media.js';
import { ExercisePicker } from '../library/ExercisePicker.js';
import { WorkoutBar } from './WorkoutBar.js';
import { WorkoutBlock, type SetChange } from './WorkoutBlock.js';
import { setsInOrder, workoutBlocks } from '../../domain/workout/exercise-group.js';
import './workout.css';
import type { ActiveWorkout } from '../../domain/entities/active-workout.js';
import type { RestTimer } from '../../domain/entities/rest-timer.js';
import type { WorkoutSnapshot } from '../../domain/entities/workout-snapshot.js';
import type { ExerciseSet } from '../../domain/entities/exercise-set.js';
import { SetType } from '../../domain/enums/set-type.js';
import { GroupType } from '../../domain/enums/group-type.js';
import { WorkoutStatus } from '../../domain/enums/workout-status.js';
import { TimerStatus } from '../../domain/enums/timer-status.js';
import { calculateRemainingMs } from '../../domain/math/timer-math.js';
import { getAppDatabase } from '../../services/db-provider.js';
import { ActiveWorkoutService } from '../../services/active-workout-service.js';
import { ExerciseLibraryService } from '../../services/exercise-library-service.js';
import { SettingsService } from '../../services/settings-service.js';
import {
  type AdvancedTrackingSettings,
  DEFAULT_ADVANCED_TRACKING_SETTINGS,
} from '../../domain/settings/advanced-tracking-settings.js';
import { ProgressionEngine } from '../../domain/progression/progression-engine.js';
import type {
  ProgressionSuggestion,
  ProgressionSetSuggestion,
} from '../../domain/progression/types.js';
import { serviceWorkerManager } from '../../services/service-worker-manager.js';
import type { Exercise } from '../../domain/entities/exercise.js';
import { isAndroidApk } from '../../platform/native-incoming-json.js';
import {
  nativeTimerState,
  onNativeTimerChanged,
  openExactAlarmSettings,
} from '../../platform/native-rest-timer.js';
import {
  notificationAdapter,
  hapticsAdapter,
  lifecycleAdapter,
  type AppState,
} from '../../platform/index.js';

const PLAIN_SETS: readonly SetType[] = [SetType.NORMAL, SetType.TOP_SET, SetType.BACKOFF];

const Exercise3D = lazy(() => import('../../exercise-3d/Exercise3D.js'));

export const WorkoutView: React.FC = () => {
  const [, startTransition] = useTransition();

  const wide = useMedia('(min-width: 1100px)');
  const [service, setService] = useState<ActiveWorkoutService | null>(null);
  const [exerciseLibService] = useState(() => new ExerciseLibraryService());
  const [settingsService] = useState(() => new SettingsService(getAppDatabase()));
  const [advancedSettings, setAdvancedSettings] = useState<AdvancedTrackingSettings>(
    DEFAULT_ADVANCED_TRACKING_SETTINGS,
  );
  const [progressionSuggestions, setProgressionSuggestions] = useState<
    Record<string, ProgressionSuggestion>
  >({});
  const [libraryExercises, setLibraryExercises] = useState<Exercise[]>([]);
  const [substitutionSlotId, setSubstitutionSlotId] = useState<string | null>(null);
  const [favoriteExerciseIds, setFavoriteExerciseIds] = useState<string[]>([]);
  useEffect(() => {
    let mounted = true;
    void exerciseLibService
      .initialize()
      .then(async () => {
        const [catalog, favorites] = await Promise.all([
          exerciseLibService.getExercises(),
          exerciseLibService.getFavoriteIds(),
        ]);
        if (mounted) {
          setLibraryExercises(catalog);
          setFavoriteExerciseIds(favorites);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [exerciseLibService]);
  const [activeWorkout, setActiveWorkout] = useState<ActiveWorkout | null>(null);
  const [sharing, setSharing] = useState(false);
  const [unfinishedExisting, setUnfinishedExisting] = useState<ActiveWorkout | null>(null);
  const [timer, setTimer] = useState<RestTimer | null>(null);
  const [timerRemainingSeconds, setTimerRemainingSeconds] = useState<number>(0);
  const [timerAnnouncement, setTimerAnnouncement] = useState('');
  const [timerWarning, setTimerWarning] = useState<string | null>(null);
  const [exactAlarmNeedsAccess, setExactAlarmNeedsAccess] = useState(false);
  const prevRunningRef = React.useRef(false);
  const announcedMilestones = React.useRef<Set<number>>(new Set());

  useEffect(() => {
    const remaining = timer ? Math.ceil(calculateRemainingMs(timer, Date.now()) / 1000) : 0;
    const isRunning = timer?.status === TimerStatus.RUNNING;
    const isFinished = remaining <= 0;
    const m = Math.floor(Math.max(0, remaining) / 60);
    const s = Math.max(0, remaining) % 60;
    const formatted = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

    if (remaining > 35) {
      announcedMilestones.current.clear();
    }

    if (prevRunningRef.current !== isRunning) {
      if (isRunning) {
        setTimerAnnouncement(`Descanso iniciado: ${formatted}`);
      } else if (!isFinished) {
        setTimerAnnouncement(`Descanso pausado em ${formatted}`);
      }
      prevRunningRef.current = isRunning;
    }

    if (isRunning) {
      if (remaining === 30 && !announcedMilestones.current.has(30)) {
        announcedMilestones.current.add(30);
        setTimerAnnouncement('30 segundos restantes de descanso');
      } else if (remaining === 10 && !announcedMilestones.current.has(10)) {
        announcedMilestones.current.add(10);
        setTimerAnnouncement('10 segundos restantes de descanso');
      } else if (isFinished && !announcedMilestones.current.has(0)) {
        announcedMilestones.current.add(0);
        setTimerAnnouncement('Descanso acabou');
      }
    }
  }, [timerRemainingSeconds, timer]);

  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [previousSetsMap, setPreviousSetsMap] = useState<Record<string, readonly ExerciseSet[]>>(
    {},
  );
  const [focusModeMinimized, setFocusModeMinimized] = useState(false);

  // Group Dialog states
  const [isGroupDialogOpen, setIsGroupDialogOpen] = useState(false);
  const [selectedGroupSlots, setSelectedGroupSlots] = useState<string[]>([]);
  const [groupRestSeconds, setGroupRestSeconds] = useState<number>(60);

  // Dialog states
  const [isFinalizeDialogOpen, setIsFinalizeDialogOpen] = useState(false);
  const [isDiscardDialogOpen, setIsDiscardDialogOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Só o exercício da vez fica aberto; o que a pessoa abriu ou fechou à mão continua como ela deixou.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const scrolledTo = React.useRef<string | null>(null);

  // Ao terminar uma série, a próxima vem para perto do polegar.
  useEffect(() => {
    if (!activeWorkout) {
      scrolledTo.current = null;
      return;
    }
    const next = workoutBlocks(activeWorkout)
      .flatMap(({ slots }) => setsInOrder(slots))
      .find(({ set }) => !set.completed)?.set.id;
    const fresh = activeWorkout.exercises.every((slot) => slot.sets.every((s) => !s.completed));
    if (!next || next === scrolledTo.current) return;
    scrolledTo.current = next;
    if (fresh) return;
    const row = document.querySelector('.tita-block[data-open] .tita-set-row[data-current]');
    row?.scrollIntoView({
      block: 'center',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [activeWorkout]);
  const [completedSnapshot, setCompletedSnapshot] = useState<WorkoutSnapshot | null>(null);
  const finalizingRef = React.useRef(false);
  const editGeneration = React.useRef(0);

  // Active Workout Focus Mode effect: hides bottom nav on mobile when active workout is running
  useEffect(() => {
    if (activeWorkout && !focusModeMinimized) {
      document.body.setAttribute('data-tita-focus-mode', 'true');
    } else {
      document.body.removeAttribute('data-tita-focus-mode');
    }
    return () => {
      document.body.removeAttribute('data-tita-focus-mode');
    };
  }, [activeWorkout, focusModeMinimized]);

  /** Traz o que foi feito da última vez e a sugestão de carga de cada exercício. */
  const loadReferences = async (s: ActiveWorkoutService, workout: ActiveWorkout) => {
    const suggestions: Record<string, ProgressionSuggestion> = {};
    const history: Record<string, readonly ExerciseSet[]> = {};
    let updated = workout;
    for (const [position, ex] of workout.exercises.entries()) {
      const previous = await s.getPreviousExerciseSets(ex.exerciseId, {
        routineId: workout.sourceRoutineId,
        occurrence: workout.exercises
          .slice(0, position)
          .filter((other) => other.exerciseId === ex.exerciseId).length,
      });
      if (!previous?.length) continue;
      history[ex.id] = previous;
      // Falha, quedas e blocos já dizem como progredir; a conta de carga só vale para série comum.
      const plain =
        !isTimedExercise(ex.exerciseId) &&
        ex.sets.every((set) => PLAIN_SETS.includes(set.type) && !set.drops?.length && !set.cluster);
      const suggestion =
        plain &&
        ProgressionEngine.evaluate(
          {
            exerciseId: ex.exerciseId,
            exerciseName: ex.exerciseName,
            plannedSets: ex.sets,
            previousSets: previous,
            earlierSessions: (await s.getRecentExerciseSessions(ex.exerciseId, 3)).slice(1),
            incrementKg: (await exerciseLibService.getExerciseById(ex.exerciseId))?.increment,
          },
          undefined,
          ex.progressionStrategy,
        );
      if (suggestion) suggestions[ex.id] = suggestion;
      // Exercício todo em branco começa com os números da última vez.
      if (
        plain &&
        ex.sets.every((set) => !set.completed && set.weight === undefined && set.reps === undefined)
      ) {
        for (const [index, set] of ex.sets.entries()) {
          const last = previous[index] ?? previous[0]!;
          if (last.weight === undefined && last.reps === undefined) continue;
          updated = await s.updateSet(updated.id, ex.id, set.id, {
            weight: last.weight,
            reps: last.reps,
            durationSeconds: set.durationSeconds ?? last.durationSeconds,
          });
        }
      }
    }
    setPreviousSetsMap(history);
    setProgressionSuggestions(suggestions);
    if (updated !== workout) setActiveWorkout(updated);
  };

  // Initialize service and load current active workout
  useEffect(() => {
    let isMounted = true;

    async function init() {
      try {
        const db = getAppDatabase();
        if (!db.isOpen()) {
          await db.open();
        }
        const s = new ActiveWorkoutService(db);
        if (isMounted) {
          setService(s);
          const current = await s.getActiveWorkout();
          const adv = await settingsService.getAdvancedTrackingSettings();
          if (isMounted) {
            setAdvancedSettings(adv);
          }

          if (current) {
            setActiveWorkout(current);
            serviceWorkerManager.notifyActiveWorkoutChanged(true);
            await loadReferences(s, current);
          }
          // Load active timer
          const activeTimer = await s.getActiveTimer();
          if (activeTimer && isMounted) {
            setTimer(activeTimer);
          }
        }
      } catch (err) {
        if (isMounted) {
          setErrorMessage(workoutErrorMessage(err));
        }
      }
    }

    init();

    return () => {
      isMounted = false;
    };
  }, []);

  // Native & Web Lifecycle synchronization (restore active workout and timer on resume)
  useEffect(() => {
    if (!service) return;

    const unsubscribe = lifecycleAdapter.onAppStateChange(async (state: AppState) => {
      if (state.isActive) {
        try {
          const current = await service.getActiveWorkout();
          if (current) {
            setActiveWorkout(current);
          }
          const activeTimer = await service.getActiveTimer();
          if (activeTimer) {
            setTimer(activeTimer);
            const remaining = calculateRemainingMs(activeTimer, Date.now());
            if (remaining <= 0 && activeTimer.status === TimerStatus.RUNNING) {
              if (!isAndroidApk()) {
                notificationAdapter.playChime();
                hapticsAdapter.impact('heavy');
              }
            }
          }
        } catch {
          // Ignore background sync errors
        }
      }
    });

    return () => {
      unsubscribe();
    };
  }, [service]);

  useEffect(() => {
    if (!service || !isAndroidApk()) return;
    let live = true;
    let listener: { remove: () => Promise<void> } | null = null;
    void onNativeTimerChanged(() => {
      void service.getActiveTimer().then((updated) => {
        if (live) setTimer(updated);
      });
    }).then((handle) => {
      if (!live) void handle?.remove();
      else listener = handle;
    });
    return () => {
      live = false;
      void listener?.remove();
    };
  }, [service]);

  // Timer countdown synchronization (derived purely from deadline, zero tick drift)
  useEffect(() => {
    if (!timer || timer.status !== TimerStatus.RUNNING) {
      if (timer && timer.status === TimerStatus.PAUSED) {
        const rem = Math.ceil((timer.remainingMsWhenPaused ?? 0) / 1000);
        setTimerRemainingSeconds(rem);
      } else {
        setTimerRemainingSeconds(0);
      }
      return;
    }

    // Paint the deadline-derived value immediately instead of flashing 00:00
    // until the first 500 ms tick. Countdown and persistence rules are unchanged.
    setTimerRemainingSeconds(Math.ceil(calculateRemainingMs(timer, Date.now()) / 1000));
    const interval = setInterval(() => {
      const remainingMs = calculateRemainingMs(timer, Date.now());
      const remainingSec = Math.ceil(remainingMs / 1000);
      setTimerRemainingSeconds(remainingSec);

      if (remainingMs <= 0) {
        setTimer((prev) => (prev ? { ...prev, status: TimerStatus.COMPLETED } : null));
        if (!isAndroidApk()) {
          notificationAdapter.playChime();
          hapticsAdapter.impact('heavy');
        }
        clearInterval(interval);
      }
    }, 500);

    return () => clearInterval(interval);
  }, [timer]);

  /** Séries de um exercício novo, com o que foi feito da última vez. Sem histórico, ficam vazias. */
  const plannedSets = (previous: readonly ExerciseSet[] | null): Partial<ExerciseSet>[] =>
    [0, 1, 2].map((index) => {
      const last = previous?.[index] ?? previous?.[0];
      return { weight: last?.weight, reps: last?.reps, durationSeconds: last?.durationSeconds };
    });

  /** Começa um treino com os exercícios escolhidos na hora. */
  const handleStartWorkout = async (chosen: readonly Exercise[]) => {
    if (!service || chosen.length === 0) return;
    setErrorMessage(null);
    const exercises = await Promise.all(
      chosen.map(async (exercise, index) => {
        const previous = await service.getPreviousExerciseSets(exercise.id);
        if (previous) setPreviousSetsMap((map) => ({ ...map, [`slot-${index + 1}`]: previous }));
        return {
          id: `slot-${index + 1}`,
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          order: index + 1,
          targetRestSeconds: exercise.defaultRestSeconds ?? 90,
          sets: plannedSets(previous).map((set, setIndex) => ({
            ...set,
            id: `set-${index + 1}-${setIndex + 1}`,
            setNumber: setIndex + 1,
            type: SetType.NORMAL,
            completed: false,
          })),
        };
      }),
    );
    const result = await service.startWorkout({ title: 'Treino livre', exercises });
    setPickerOpen(false);
    if (result.type === 'started') {
      setActiveWorkout(result.workout);
      setUnfinishedExisting(null);
      serviceWorkerManager.notifyActiveWorkoutChanged(true);
      setSaveStatus('saved');
      window.scrollTo({ top: 0 });
    } else if (result.type === 'mustResume') {
      setUnfinishedExisting(result.existing);
      serviceWorkerManager.notifyActiveWorkoutChanged(true);
    } else {
      setErrorMessage(workoutErrorMessage(result.error));
      setSaveStatus('error');
    }
  };

  // Handler: Resume existing workout
  const handleResumeWorkout = async () => {
    if (!service) return;
    const target = unfinishedExisting ?? activeWorkout;
    if (!target) return;

    setSaveStatus('saving');
    try {
      const resumed = await service.resumeWorkout(target.id);
      setActiveWorkout(resumed);
      setUnfinishedExisting(null);
      serviceWorkerManager.notifyActiveWorkoutChanged(true);
      setSaveStatus('saved');
    } catch (err) {
      setErrorMessage(workoutErrorMessage(err));
      setSaveStatus('error');
    }
  };

  // Handler: Pause workout
  const handlePauseWorkout = async () => {
    if (!service || !activeWorkout) return;
    setSaveStatus('saving');
    try {
      const paused = await service.pauseWorkout(activeWorkout.id);
      setActiveWorkout(paused);
      setSaveStatus('saved');
    } catch (err) {
      setErrorMessage(workoutErrorMessage(err));
      setSaveStatus('error');
    }
  };

  // Handler: Discard workout
  const handleDiscardWorkout = async () => {
    if (!service) return;
    const target = activeWorkout ?? unfinishedExisting;
    if (!target) return;

    setSaveStatus('saving');
    try {
      await service.discardWorkout(target.id);
      setActiveWorkout(null);
      setUnfinishedExisting(null);
      setTimer(null);
      setIsDiscardDialogOpen(false);
      serviceWorkerManager.notifyActiveWorkoutChanged(false);
      setSaveStatus('saved');
    } catch (err) {
      setErrorMessage(workoutErrorMessage(err));
      setSaveStatus('error');
    }
  };

  // Handler: Immediate Set Editing & Completion
  const handleUpdateSet = async (exerciseSlotId: string, setId: string, updates: SetChange) => {
    if (!service || !activeWorkout || finalizingRef.current) return;
    const generation = editGeneration.current;

    setSaveStatus('saving');
    try {
      const updated = await service.updateSet(activeWorkout.id, exerciseSlotId, setId, updates);
      if (generation !== editGeneration.current) return;
      setActiveWorkout(updated);
      setErrorMessage(null);
      setSaveStatus('saved');

      const saved = updated.exercises
        .find((slot) => slot.id === exerciseSlotId)
        ?.sets.find((set) => set.id === setId);
      const wasDone = activeWorkout.exercises
        .find((slot) => slot.id === exerciseSlotId)
        ?.sets.find((set) => set.id === setId)?.completed;
      if (saved?.completed && !wasDone) hapticsAdapter.impact('medium');

      // Refresh timer if triggered
      const activeTimer = await service.getActiveTimer();
      if (generation !== editGeneration.current) return;
      setTimer(activeTimer);
      if (activeTimer) {
        if (isAndroidApk() && activeTimer.status === TimerStatus.RUNNING) {
          const native = await nativeTimerState();
          if (native && !native.notificationsAllowed)
            setTimerWarning(
              'Permita notificações do Titã nas configurações do Android para receber alertas fora do app.',
            );
          else if (native && !native.exactAlertsAllowed)
            setTimerWarning(
              'Ative alarmes precisos para avisos pontuais com a tela apagada. O timer continua contando.',
            );
          else setTimerWarning(null);
          setExactAlarmNeedsAccess(Boolean(native && !native.exactAlertsAllowed));
        }
        if (
          !isAndroidApk() &&
          activeTimer.status === TimerStatus.RUNNING &&
          activeTimer.deadlineAt
        ) {
          notificationAdapter.scheduleNotification({
            id: 1001,
            title: 'Descanso acabou',
            body: 'Hora da próxima série.',
            scheduleAt: new Date(activeTimer.deadlineAt),
          });
        }
      }
    } catch (err) {
      if (generation !== editGeneration.current) return;
      setErrorMessage(workoutErrorMessage(err));
      setSaveStatus('error');
    }
  };

  // Handler: Apply Progression Suggestion
  const handleApplySuggestion = async (
    slotId: string,
    suggestion: ProgressionSuggestion,
    customSets?: readonly ProgressionSetSuggestion[],
  ) => {
    if (!service || !activeWorkout) return;
    const exerciseSlot = activeWorkout.exercises.find((e) => e.id === slotId);
    if (!exerciseSlot) return;

    const setsToApply = customSets ?? suggestion.suggestedSets;
    setSaveStatus('saving');
    try {
      let currentWorkout = activeWorkout;
      for (let i = 0; i < exerciseSlot.sets.length && i < setsToApply.length; i++) {
        const existingSet = exerciseSlot.sets[i]!;
        const suggested = setsToApply[i]!;
        currentWorkout = await service.updateSet(
          currentWorkout.id,
          exerciseSlot.id,
          existingSet.id,
          {
            weight: suggested.weight,
            reps: suggested.reps,
            type: suggested.type ?? existingSet.type,
          },
        );
      }
      setActiveWorkout(currentWorkout);
      // Remove applied suggestion
      setProgressionSuggestions((prev) => {
        const next = { ...prev };
        delete next[slotId];
        return next;
      });
      setSuccessNotice(
        `Carga ajustada em ${builtinExerciseName(exerciseSlot.exerciseId, exerciseSlot.exerciseName)}.`,
      );
      setSaveStatus('saved');
    } catch (err) {
      setErrorMessage(workoutErrorMessage(err));
      setSaveStatus('error');
    }
  };

  // Handler: Ignore Progression Suggestion
  const handleIgnoreSuggestion = (slotId: string) => {
    setProgressionSuggestions((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
  };

  // Handler: Open Group Dialog
  const handleOpenGroupDialog = (initialSlotId: string) => {
    setSelectedGroupSlots([initialSlotId]);
    setGroupRestSeconds(60);
    setIsGroupDialogOpen(true);
  };

  // Handler: Create Exercise Group (Superset / Circuit)
  const handleCreateGroup = async () => {
    if (!service || !activeWorkout || selectedGroupSlots.length < 2) return;
    setSaveStatus('saving');
    try {
      const updated = await service.createExerciseGroup(
        activeWorkout.id,
        selectedGroupSlots,
        selectedGroupSlots.length === 2
          ? GroupType.SUPERSET
          : selectedGroupSlots.length === 3
            ? GroupType.TRI_SET
            : GroupType.GIANT_SET,
        groupRestSeconds,
      );
      setActiveWorkout(updated);
      setIsGroupDialogOpen(false);
      setSuccessNotice('Exercícios conjugados.');
      setSaveStatus('saved');
    } catch (err) {
      setErrorMessage(workoutErrorMessage(err));
      setSaveStatus('error');
    }
  };

  // Handler: Remove Exercise Group
  const handleRemoveGroup = async (groupId: string) => {
    if (!service || !activeWorkout) return;
    setSaveStatus('saving');
    try {
      const updated = await service.removeExerciseGroup(activeWorkout.id, groupId);
      setActiveWorkout(updated);
      setSuccessNotice('Conjugado desfeito.');
      setSaveStatus('saved');
    } catch (err) {
      setErrorMessage(workoutErrorMessage(err));
      setSaveStatus('error');
    }
  };

  // Handler: Add set to exercise
  const handleAddSet = async (slotIds: readonly string[]) => {
    if (!service || !activeWorkout) return;
    setSaveStatus('saving');
    try {
      let updated = activeWorkout;
      for (const slotId of slotIds) updated = await service.addSet(activeWorkout.id, slotId);
      setActiveWorkout(updated);
      setSaveStatus('saved');
    } catch (err) {
      setErrorMessage(workoutErrorMessage(err));
      setSaveStatus('error');
    }
  };

  // Handler: Remove set from exercise
  const handleRemoveSet = async (exerciseSlotId: string, setId: string) => {
    if (!service || !activeWorkout) return;
    setSaveStatus('saving');
    try {
      const updated = await service.removeSet(activeWorkout.id, exerciseSlotId, setId);
      setActiveWorkout(updated);
      setSaveStatus('saved');
    } catch (err) {
      setErrorMessage(workoutErrorMessage(err));
      setSaveStatus('error');
    }
  };

  const handleAddExercises = async (chosen: readonly Exercise[]) => {
    if (!service || !activeWorkout) return;
    setSaveStatus('saving');
    try {
      let updated = activeWorkout;
      for (const exercise of chosen) {
        const previous = await service.getPreviousExerciseSets(exercise.id);
        updated = await service.addExercise(activeWorkout.id, {
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          targetRestSeconds: exercise.defaultRestSeconds ?? 90,
          initialSetsCount: 3,
          initialSets: plannedSets(previous),
        });
        const slotId = updated.exercises.at(-1)!.id;
        if (previous) setPreviousSetsMap((map) => ({ ...map, [slotId]: previous }));
      }
      setActiveWorkout(updated);
      setPickerOpen(false);
      setSaveStatus('saved');
      // Exercícios criados agora precisam estar no catálogo para trocar depois.
      setLibraryExercises(await exerciseLibService.getExercises());
    } catch (err) {
      setErrorMessage(workoutErrorMessage(err));
      setSaveStatus('error');
    }
  };

  const handleRemoveExercise = async (slotId: string) => {
    if (!service || !activeWorkout) return;
    try {
      setActiveWorkout(await service.removeExercise(activeWorkout.id, slotId));
    } catch (err) {
      setErrorMessage(workoutErrorMessage(err));
    }
  };

  /** Cluster: marca o bloco e conta o descanso curto. No último, a série inteira está feita. */
  const handleBlockDone = async (slotId: string, set: ExerciseSet) => {
    if (!service || !activeWorkout || !set.cluster) return;
    const { blocks, reps, restSeconds, done = 0 } = set.cluster;
    const next = Math.min(blocks, done + 1);
    await handleUpdateSet(slotId, set.id, (saved) => ({
      cluster: { ...saved.cluster!, done: next },
      ...(next === blocks
        ? { completed: true, weight: saved.weight ?? 0, reps: blocks * reps }
        : {}),
    }));
    if (next < blocks) setTimer(await service.startRestTimer(restSeconds, activeWorkout.id));
  };

  // Handler: Timer Controls
  const handleToggleTimer = async () => {
    if (!service || !timer) return;
    if (timer.status === TimerStatus.RUNNING) {
      const paused = await service.pauseTimer();
      if (paused) {
        setTimer(paused);
        if (!isAndroidApk()) notificationAdapter.cancelNotification(1001);
      }
    } else if (timer.status === TimerStatus.PAUSED) {
      const resumed = await service.resumeTimer();
      if (resumed) {
        setTimer(resumed);
        if (!isAndroidApk() && resumed.deadlineAt) {
          notificationAdapter.scheduleNotification({
            id: 1001,
            title: 'Descanso acabou',
            body: 'Hora da próxima série.',
            scheduleAt: new Date(resumed.deadlineAt),
          });
        }
      }
    }
  };

  const handleAddTimerSeconds = async (seconds: number) => {
    if (!service) return;
    const updated = await service.addTimerSeconds(seconds);
    if (updated) {
      setTimer(updated);
      if (!isAndroidApk() && updated.status === TimerStatus.RUNNING && updated.deadlineAt) {
        notificationAdapter.scheduleNotification({
          id: 1001,
          title: 'Descanso acabou',
          body: 'Hora da próxima série.',
          scheduleAt: new Date(updated.deadlineAt),
        });
      }
    }
  };

  const handleSkipTimer = async () => {
    if (!service) return;
    await service.skipTimer();
    if (!isAndroidApk()) notificationAdapter.cancelNotification(1001);
    setTimer(null);
  };

  // Handler: Finalize workout
  const handleFinalizeWorkout = async () => {
    if (!service || !activeWorkout || finalizingRef.current) return;
    finalizingRef.current = true;
    setSaveStatus('saving');
    try {
      const snapshot = await service.finalizeWorkout(activeWorkout.id);
      editGeneration.current += 1;
      setErrorMessage(null);
      serviceWorkerManager.notifyActiveWorkoutChanged(false);
      startTransition(() => {
        setCompletedSnapshot(snapshot);
        setActiveWorkout(null);
        setTimer(null);
        setIsFinalizeDialogOpen(false);
        setSaveStatus('saved');
      });
    } catch (err) {
      setErrorMessage(workoutErrorMessage(err));
      setSaveStatus('error');
    } finally {
      finalizingRef.current = false;
    }
  };

  const discardDialog = (
    <Dialog
      isOpen={isDiscardDialogOpen}
      onClose={() => setIsDiscardDialogOpen(false)}
      title="Descartar este treino?"
      description="As séries que você já marcou nele serão apagadas. Não dá para desfazer."
      footer={
        <>
          <Button variant="secondary" onClick={() => setIsDiscardDialogOpen(false)}>
            Voltar ao treino
          </Button>
          <Button
            variant="danger"
            onClick={handleDiscardWorkout}
            data-testid="confirm-discard-workout"
          >
            Descartar
          </Button>
        </>
      }
    />
  );

  if (completedSnapshot) {
    const done = completedSnapshot.exercises.filter((exercise) =>
      exercise.sets.some((set) => set.completed),
    );
    return (
      <div className="tita-workout-done" data-testid="workout-completion-summary">
        <header className="tita-workout-done__hero">
          <div>
            <h1 className="tita-page-title">Treino salvo</h1>
            <p>{completedSnapshot.title}</p>
          </div>
          <dl className="tita-facts" data-testid="completion-extra-stats">
            <div>
              <dt>Volume</dt>
              <dd>{completedSnapshot.totalVolumeKg.toLocaleString('pt-BR')} kg</dd>
            </div>
            <div>
              <dt>Séries</dt>
              <dd>{completedSnapshot.completedSetsCount}</dd>
            </div>
            <div>
              <dt>Repetições</dt>
              <dd>{completedSnapshot.totalReps}</dd>
            </div>
            <div>
              <dt>Duração</dt>
              <dd>{Math.round(completedSnapshot.activeDurationMs / 60000)} min</dd>
            </div>
          </dl>
        </header>
        <RoastBox snapshot={completedSnapshot} />
        <ul>
          {done.map((exercise, index) => (
            <li key={`${exercise.exerciseId}-${index}`}>
              <ExerciseThumb exerciseId={exercise.exerciseId} />
              <div>
                <strong>{builtinExerciseName(exercise.exerciseId, exercise.exerciseName)}</strong>
                <span>
                  {exercise.sets
                    .filter((set) => set.completed)
                    .map((set) => formatSet(exercise.exerciseId, set))
                    .join(', ')}
                </span>
              </div>
            </li>
          ))}
        </ul>
        <div className="tita-workout-done__actions">
          <Button
            size="lg"
            leftIcon={<UploadIcon size={20} />}
            onClick={() => setSharing(true)}
            data-testid="share-completed-workout"
          >
            Compartilhar treino
          </Button>
          <Button size="lg" variant="secondary" onClick={() => setCompletedSnapshot(null)}>
            Concluir
          </Button>
        </div>
        {sharing && (
          <ShareWorkoutDialog
            snapshot={completedSnapshot}
            onClose={() => setSharing(false)}
            onRenamed={(renamed) => setCompletedSnapshot((now) => now && renamed)}
          />
        )}
        <nav aria-label="Depois do treino">
          <Link to="/history">Ver histórico</Link>
          <Link to="/progress">Ver progresso</Link>
          <Link to="/routines">Ver rotinas</Link>
        </nav>
      </div>
    );
  }

  // Um treino aberto precisa ser retomado ou descartado antes de começar outro.
  if (unfinishedExisting) {
    return (
      <div className="tita-workout-done" data-testid="unfinished-workout-prompt">
        <div>
          <h1 className="tita-page-title">Você tem um treino aberto</h1>
          <p>
            {unfinishedExisting.title}, iniciado em{' '}
            {new Date(unfinishedExisting.startedAt).toLocaleString('pt-BR', {
              day: 'numeric',
              month: 'long',
              hour: '2-digit',
              minute: '2-digit',
            })}
            . Retome ou descarte antes de começar outro.
          </p>
        </div>
        <Button size="lg" onClick={handleResumeWorkout}>
          Retomar treino
        </Button>
        <Button variant="danger" onClick={() => setIsDiscardDialogOpen(true)}>
          Descartar
        </Button>
        {discardDialog}
      </div>
    );
  }

  if (!activeWorkout) {
    return (
      <>
        <HomeTrainingSummary
          onStart={() => setPickerOpen(true)}
          onStartRoutine={(routine: Routine) => {
            if (!service) return;
            void startRoutineWorkout(routine, service, exerciseLibService)
              .then(async (result) => {
                if (result.type === 'started') {
                  setActiveWorkout(result.workout);
                  serviceWorkerManager.notifyActiveWorkoutChanged(true);
                  await loadReferences(service, result.workout);
                } else if (result.type === 'mustResume') {
                  setUnfinishedExisting(result.existing);
                } else {
                  setErrorMessage(workoutErrorMessage(result.error));
                }
              })
              .catch((error: unknown) =>
                setErrorMessage(error instanceof Error ? error.message : 'Erro ao iniciar rotina.'),
              );
          }}
          startDisabled={!service}
          error={errorMessage}
          onDismissError={() => setErrorMessage(null)}
        />
        <ExercisePicker
          isOpen={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onConfirm={handleStartWorkout}
        />
      </>
    );
  }

  const isPaused = activeWorkout.status === WorkoutStatus.PAUSED;
  const totalCompletedSets = activeWorkout.exercises.reduce(
    (count, ex) => count + ex.sets.filter((s) => s.completed).length,
    0,
  );
  const totalSetsCount = activeWorkout.exercises.reduce((count, ex) => count + ex.sets.length, 0);
  const catalogOf = (exerciseId: string) =>
    libraryExercises.find((exercise) => exercise.id === substitutionCatalogId(exerciseId));

  const blocks = workoutBlocks(activeWorkout);
  const currentSet = blocks
    .flatMap(({ slots }) => setsInOrder(slots))
    .find(({ set }) => !set.completed);
  const blockProgress = currentSet?.set.cluster?.done ?? 0;

  const resting =
    timer?.status === TimerStatus.RUNNING ||
    (timer?.status === TimerStatus.PAUSED && timerRemainingSeconds > 0);

  return (
    <div className="tita-workout" data-testid="active-workout-session">
      <div className="tita-workout__main">
        {focusModeMinimized && (
          <div className="tita-workout__resume" data-testid="focus-mode-minimized-banner">
            <span>
              Treino aberto, {totalCompletedSets} de {totalSetsCount} séries
            </span>
            <Button
              onClick={() => setFocusModeMinimized(false)}
              data-testid="resume-focus-mode-btn"
            >
              Voltar ao treino
            </Button>
          </div>
        )}
        <header className="tita-workout__head">
          <div>
            <h1 className="tita-page-title">{activeWorkout.title}</h1>
            <p>
              {isPaused
                ? 'Pausado'
                : `Começou às ${new Date(activeWorkout.startedAt).toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`}
              {', '}
              <span data-testid="save-status-indicator" data-state={saveStatus}>
                {saveStatus === 'saving'
                  ? 'salvando...'
                  : saveStatus === 'error'
                    ? 'erro ao salvar'
                    : 'tudo salvo'}
              </span>
            </p>
          </div>
          {isPaused && <Button onClick={handleResumeWorkout}>Retomar</Button>}
          <AnchoredMenu label="Opções do treino" className="tita-workout__menu">
            {!isPaused && <button onClick={handlePauseWorkout}>Pausar treino</button>}
            <button onClick={() => setFocusModeMinimized(true)} data-testid="leave-focus-mode">
              Usar o resto do app
            </button>
            <button
              onClick={() => setIsDiscardDialogOpen(true)}
              data-testid="discard-workout-button"
            >
              Descartar treino
            </button>
          </AnchoredMenu>
        </header>

        {timerWarning && (
          <StatusBanner
            type="warning"
            message={timerWarning}
            action={
              exactAlarmNeedsAccess
                ? { label: 'Ativar alarmes precisos', onClick: () => void openExactAlarmSettings() }
                : undefined
            }
            onDismiss={() => setTimerWarning(null)}
          />
        )}
        {errorMessage && (
          <StatusBanner
            type="error"
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
          />
        )}
        {successNotice && (
          <StatusBanner
            type="success"
            message={successNotice}
            onDismiss={() => setSuccessNotice(null)}
          />
        )}

        {blocks.map(({ group, slots }) => {
          const id = slots[0]!.id;
          const isCurrent = slots.some((slot) => slot.id === currentSet?.slot.id);
          return (
            <WorkoutBlock
              key={id}
              slots={slots}
              group={group}
              open={toggled[id] ?? isCurrent}
              currentSetId={
                isCurrent
                  ? currentSet?.set.id
                  : setsInOrder(slots).find(({ set }) => !set.completed)?.set.id
              }
              isCardio={(exerciseId) => catalogOf(exerciseId)?.category === 'Cardio'}
              previous={previousSetsMap}
              suggestions={progressionSuggestions}
              settings={advancedSettings}
              canSubstitute={(slot) =>
                slot.sets.some((set) => !set.completed) && catalogOf(slot.exerciseId) !== undefined
              }
              canGroup={activeWorkout.exercises.length > 1}
              onToggle={() =>
                setToggled((current) => ({ ...current, [id]: !(current[id] ?? isCurrent) }))
              }
              onUpdateSet={(slotId, setId, change) => void handleUpdateSet(slotId, setId, change)}
              onBlockDone={(slotId, set) => void handleBlockDone(slotId, set)}
              onAddSet={(slotIds) => void handleAddSet(slotIds)}
              onRemoveSet={(slotId, setId) => void handleRemoveSet(slotId, setId)}
              onSubstitute={setSubstitutionSlotId}
              onGroup={handleOpenGroupDialog}
              onUngroup={(groupId) => void handleRemoveGroup(groupId)}
              onRemove={(slotId) => void handleRemoveExercise(slotId)}
              onApplySuggestion={(slotId, suggestion, sets) =>
                void handleApplySuggestion(slotId, suggestion, sets)
              }
              onIgnoreSuggestion={handleIgnoreSuggestion}
            />
          );
        })}

        <div className="tita-workout__end">
          <Button
            size="lg"
            variant="secondary"
            onClick={() => setPickerOpen(true)}
            data-testid="add-exercise-to-workout"
            leftIcon={<PlusIcon size={20} />}
          >
            Adicionar exercício
          </Button>
        </div>

        <WorkoutBar
          done={totalCompletedSets}
          total={totalSetsCount}
          resting={resting}
          timerPaused={timer?.status === TimerStatus.PAUSED}
          remaining={timerRemainingSeconds}
          restTotal={timer?.durationSeconds ?? 0}
          restLabel={blockProgress > 0 ? 'Próximo bloco' : 'Descanso'}
          announcement={timerAnnouncement}
          onAdd={(seconds) => void handleAddTimerSeconds(seconds)}
          onToggleTimer={() => void handleToggleTimer()}
          onSkip={() => void handleSkipTimer()}
          onFinalize={() => setIsFinalizeDialogOpen(true)}
        />
      </div>

      <aside className="tita-workout__queue" aria-label="Exercícios deste treino">
        {wide && currentSet && (
          <div className="tita-workout__stage">
            <Suspense fallback={<ExerciseThumb exerciseId={currentSet.slot.exerciseId} eager />}>
              <Exercise3D
                key={currentSet.slot.exerciseId}
                exerciseId={currentSet.slot.exerciseId}
                name={builtinExerciseName(currentSet.slot.exerciseId, currentSet.slot.exerciseName)}
                stageOnly
              />
            </Suspense>
          </div>
        )}
        <h2>Neste treino</h2>
        <ol>
          {activeWorkout.exercises.map((slot) => {
            const done = slot.sets.filter((set) => set.completed).length;
            return (
              <li key={slot.id}>
                <a
                  href={`#exercicio-${slot.id}`}
                  data-done={done === slot.sets.length || undefined}
                  aria-current={slot.id === currentSet?.slot.id ? 'step' : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    document.getElementById(`exercicio-${slot.id}`)?.scrollIntoView();
                  }}
                >
                  <ExerciseThumb exerciseId={slot.exerciseId} />
                  <span>{builtinExerciseName(slot.exerciseId, slot.exerciseName)}</span>
                  <span>
                    {done}/{slot.sets.length}
                  </span>
                </a>
              </li>
            );
          })}
        </ol>
      </aside>

      <ExercisePicker
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onConfirm={handleAddExercises}
        excludedIds={activeWorkout.exercises.map((slot) => slot.exerciseId)}
      />

      {substitutionSlotId && activeWorkout.exercises.find((s) => s.id === substitutionSlotId) && (
        <ExerciseSubstitutionDialog
          workout={activeWorkout}
          slot={activeWorkout.exercises.find((s) => s.id === substitutionSlotId)!}
          catalog={libraryExercises}
          favorites={favoriteExerciseIds}
          onClose={() => setSubstitutionSlotId(null)}
          onConfirm={async (replacementId) => {
            if (!service) return;
            const updated = await service.substituteExercise(
              activeWorkout.id,
              substitutionSlotId,
              replacementId,
              'alternative',
            );
            const previous = await service.getPreviousExerciseSets(replacementId);
            const slotId = updated.substitutions!.at(-1)!.toSlotId;
            if (previous) setPreviousSetsMap((map) => ({ ...map, [slotId]: previous }));
            setActiveWorkout(updated);
            setSubstitutionSlotId(null);
            setSuccessNotice('Exercício trocado. As séries já feitas continuam no treino.');
          }}
        />
      )}

      <Dialog
        isOpen={isFinalizeDialogOpen}
        onClose={() => setIsFinalizeDialogOpen(false)}
        title="Finalizar treino?"
        description={
          totalCompletedSets < totalSetsCount
            ? `Você fez ${totalCompletedSets} de ${totalSetsCount} séries. As que faltam não entram no histórico.`
            : `As ${totalSetsCount} séries vão para o histórico.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsFinalizeDialogOpen(false)}>
              Continuar treinando
            </Button>
            <Button onClick={handleFinalizeWorkout} data-testid="confirm-finalize-button">
              Finalizar e salvar
            </Button>
          </>
        }
      />
      {discardDialog}

      <Dialog
        isOpen={isGroupDialogOpen}
        onClose={() => setIsGroupDialogOpen(false)}
        title="Conjugar exercícios"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsGroupDialogOpen(false)}>
              Cancelar
            </Button>
            <Button
              disabled={selectedGroupSlots.length < 2}
              onClick={handleCreateGroup}
              data-testid="confirm-create-group-btn"
            >
              Conjugar
            </Button>
          </>
        }
      >
        <div className="tita-group-options">
          <div>
            {activeWorkout.exercises.map((slot) => (
              <label key={slot.id}>
                <input
                  type="checkbox"
                  checked={selectedGroupSlots.includes(slot.id)}
                  onChange={(event) =>
                    setSelectedGroupSlots((ids) =>
                      event.target.checked ? [...ids, slot.id] : ids.filter((id) => id !== slot.id),
                    )
                  }
                  data-testid={`checkbox-group-slot-${slot.id}`}
                />
                {builtinExerciseName(slot.exerciseId, slot.exerciseName)}
              </label>
            ))}
          </div>
          <label className="tita-group-options__field">
            Descanso depois da volta, em segundos
            <input
              type="number"
              inputMode="numeric"
              min="0"
              step="15"
              value={groupRestSeconds}
              onChange={(event) => setGroupRestSeconds(Number(event.target.value) || 0)}
            />
          </label>
        </div>
      </Dialog>
    </div>
  );
};
