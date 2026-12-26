import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { Routine, RoutineGroup } from '../../domain/entities/routine.js';
import type { Exercise } from '../../domain/entities/exercise.js';
import { techniqueOf, type SetTechnique } from '../../domain/entities/set-technique.js';
import { generateId } from '../../domain/common/id.js';
import { GroupType } from '../../domain/enums/group-type.js';
import { formatGoal } from '../../ui/set-format.js';
import { SetType } from '../../domain/enums/set-type.js';
import { ProgressionStrategyType } from '../../domain/enums/progression-strategy-type.js';
import { RoutineService } from '../../services/routine-service.js';
import { ExerciseLibraryService } from '../../services/exercise-library-service.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { isTimedExercise } from '../../exercise-3d/media.js';
import { ExercisePicker } from '../library/ExercisePicker.js';
import { AnchoredMenu } from '../../ui/components/AnchoredMenu.js';
import { CrossIcon, PlusIcon } from '../../ui/components/icons.js';
import { WEEKDAYS, WEEKDAY_SHORT, isOptionalRoutine, type Weekday } from '../../domain/weekday.js';
import { Dialog, Button, Field, SET_TYPE_LABELS, StatusBanner } from '../../ui/components/index.js';

interface RoutineEditorDialogProps {
  isOpen: boolean;
  onClose: () => void;
  routineToEdit?: Routine | null;
  onSaved: () => void;
  routineService: RoutineService;
}

interface EditableSet extends SetTechnique {
  type: SetType;
  targetLoad?: number;
  targetReps?: number;
  minReps?: number;
  maxReps?: number;
  targetRir?: number;
  restSeconds?: number;
  notes?: string;
}

interface EditableSlot {
  id: string;
  exerciseId: string;
  exerciseName: string;
  primaryMuscle?: string;
  restSeconds: number;
  notes?: string;
  progressionStrategy?: ProgressionStrategyType;
  alternativeIds?: readonly string[];
  /** Feito em seguida ao próximo, sem descanso entre os dois. */
  joinsNext?: boolean;
  sets: EditableSet[];
}

const SET_TYPES: readonly SetType[] = [
  SetType.NORMAL,
  SetType.WARMUP,
  SetType.FAILURE,
  SetType.DROP_SET,
  SetType.CLUSTER,
  SetType.TOP_SET,
  SetType.BACKOFF,
];

/** Séries sem número combinado. */
const TO_FAILURE: readonly SetType[] = [SetType.FAILURE, SetType.AMRAP];

/** Trocar o tipo traz o que ele precisa e tira o que não faz mais sentido. */
function withType(set: EditableSet, type: SetType): EditableSet {
  const { drops, cluster, ...rest } = set;
  return {
    ...rest,
    type,
    targetReps: TO_FAILURE.includes(type) ? undefined : (set.targetReps ?? 10),
    ...(type === SetType.DROP_SET ? { drops: drops?.length ? drops : [{}, {}] } : {}),
    // A última série até a falha também pode ter quedas.
    ...(type === SetType.FAILURE && drops?.length ? { drops } : {}),
    ...(type === SetType.CLUSTER
      ? { cluster: cluster ?? { blocks: 4, reps: 5, restSeconds: 10 } }
      : {}),
  };
}

/** Exercícios encadeados viram um grupo só. Um grupo que já existia mantém descanso e tipo. */
function buildGroups(
  slots: readonly EditableSlot[],
  existing: readonly RoutineGroup[],
): RoutineGroup[] {
  const groups: RoutineGroup[] = [];
  for (let start = 0; start < slots.length; start++) {
    let end = start;
    while (slots[end]!.joinsNext && end < slots.length - 1) end++;
    if (end === start) continue;
    const members = slots.slice(start, end + 1).map(({ id }) => id);
    const before = existing.find(({ exerciseSlotIds }) =>
      exerciseSlotIds.some((id) => members.includes(id)),
    );
    groups.push({
      id: before?.id ?? generateId('group'),
      type:
        before?.exerciseSlotIds.length === members.length
          ? before.type
          : ([GroupType.SUPERSET, GroupType.TRI_SET][members.length - 2] ?? GroupType.GIANT_SET),
      exerciseSlotIds: members,
      restAfterSeconds: before?.restAfterSeconds ?? slots[end]!.restSeconds,
    });
    start = end;
  }
  return groups;
}

export const RoutineEditorDialog: React.FC<RoutineEditorDialogProps> = ({
  isOpen,
  onClose,
  routineToEdit,
  onSaved,
  routineService,
}) => {
  const libraryService = useMemo(() => new ExerciseLibraryService(), []);

  const [name, setName] = useState('');
  const [weekday, setWeekday] = useState<Weekday | ''>('');
  const [optional, setOptional] = useState(false);
  const [notes, setNotes] = useState('');
  const [defaultProgressionStrategy, setDefaultProgressionStrategy] =
    useState<ProgressionStrategyType>(ProgressionStrategyType.DOUBLE_PROGRESSION);
  const [slots, setSlots] = useState<EditableSlot[]>([]);
  const [availableExercises, setAvailableExercises] = useState<Exercise[]>([]);
  const [isExercisePickerOpen, setIsExercisePickerOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const initializedRoutine = useRef<Routine | null | undefined>(undefined);

  // Load exercises for picker
  useEffect(() => {
    if (isOpen) {
      libraryService.initialize().then(() => {
        libraryService.getExercises().then(setAvailableExercises);
      });
    }
  }, [isOpen, libraryService]);

  useEffect(() => {
    if (!isOpen || !routineToEdit || availableExercises.length === 0) return;
    setSlots((current) =>
      current.map((slot) => {
        const exercise = availableExercises.find((item) => item.id === slot.exerciseId);
        return exercise
          ? { ...slot, exerciseName: exercise.name, primaryMuscle: exercise.primaryMuscle }
          : slot;
      }),
    );
  }, [isOpen, routineToEdit, availableExercises]);

  // Reset or populate fields
  useEffect(() => {
    if (!isOpen) {
      initializedRoutine.current = undefined;
      return;
    }
    const identity = routineToEdit ?? null;
    if (initializedRoutine.current === identity) return;
    initializedRoutine.current = identity;

    if (routineToEdit) {
      setName(routineToEdit.name);
      setWeekday(routineToEdit.weekday ?? '');
      setOptional(isOptionalRoutine(routineToEdit));
      setNotes(routineToEdit.notes || '');
      setDefaultProgressionStrategy(
        routineToEdit.defaultProgressionStrategy ?? ProgressionStrategyType.DOUBLE_PROGRESSION,
      );

      // Map routine exercises to editable slots
      const mappedSlots: EditableSlot[] = routineToEdit.exercises.map((slot) => {
        const foundEx = availableExercises.find((e) => e.id === slot.exerciseId);
        return {
          id: slot.id,
          exerciseId: slot.exerciseId,
          exerciseName: foundEx?.name || 'Exercício',
          primaryMuscle: foundEx?.primaryMuscle,
          restSeconds: slot.restSeconds ?? 90,
          notes: slot.notes,
          alternativeIds: slot.alternativeIds,
          joinsNext: routineToEdit.groups?.some(({ exerciseSlotIds }) => {
            const position = exerciseSlotIds.indexOf(slot.id);
            return position >= 0 && position < exerciseSlotIds.length - 1;
          }),
          progressionStrategy: slot.progressionStrategy ?? routineToEdit.defaultProgressionStrategy,
          sets: slot.sets.map((s) => ({
            type: s.type,
            targetLoad: s.targetLoad,
            targetReps:
              s.targetReps ?? (TO_FAILURE.includes(s.type) || s.cluster ? undefined : s.minReps),
            minReps: s.minReps,
            maxReps: s.maxReps,
            targetRir: s.targetRir,
            restSeconds: s.restSeconds ?? slot.restSeconds ?? 90,
            notes: s.notes,
            ...techniqueOf(s),
          })),
        };
      });

      setSlots(mappedSlots);
    } else {
      setName('');
      setWeekday('');
      setOptional(false);
      setNotes('');
      setDefaultProgressionStrategy(ProgressionStrategyType.DOUBLE_PROGRESSION);
      setSlots([]);
    }

    setErrorMessage(null);
  }, [isOpen, routineToEdit, availableExercises]);

  // Catalog arrival only enriches labels; it must never reset edits already typed.
  useEffect(() => {
    setSlots((current) =>
      current.map((slot) => {
        const exercise = availableExercises.find((item) => item.id === slot.exerciseId);
        return exercise
          ? { ...slot, exerciseName: exercise.name, primaryMuscle: exercise.primaryMuscle }
          : slot;
      }),
    );
  }, [availableExercises]);

  const handlePick = (chosen: Exercise[]) => {
    setSlots((current) => [
      ...current,
      ...chosen.map((exercise) => ({
        id: generateId('slot'),
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        primaryMuscle: exercise.primaryMuscle,
        restSeconds: exercise.defaultRestSeconds ?? 90,
        sets: [0, 1, 2].map(() => ({
          type: SetType.NORMAL,
          targetReps: isTimedExercise(exercise.id)
            ? exercise.category === 'Cardio'
              ? 600
              : 30
            : 10,
          restSeconds: exercise.defaultRestSeconds ?? 90,
        })),
      })),
    ]);
    setIsExercisePickerOpen(false);
  };

  const handleRemoveSlot = (index: number) => {
    setSlots((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMoveSlot = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === slots.length - 1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    setSlots((prev) => {
      const copy = [...prev];
      const temp = copy[index]!;
      copy[index] = copy[targetIndex]!;
      copy[targetIndex] = temp;
      return copy;
    });
  };

  const handleAddSetToSlot = (slotIndex: number) => {
    setSlots((prev) => {
      const copy = [...prev];
      const slot = copy[slotIndex]!;
      const lastSet = slot.sets[slot.sets.length - 1];
      const newSet: EditableSet = {
        type: lastSet ? lastSet.type : SetType.NORMAL,
        targetLoad: lastSet?.targetLoad,
        targetReps: lastSet ? lastSet.targetReps : 10,
        minReps: lastSet?.minReps,
        maxReps: lastSet?.maxReps,
        targetRir: lastSet?.targetRir,
        ...(lastSet ? techniqueOf(lastSet) : {}),
        restSeconds: lastSet?.restSeconds ?? slot.restSeconds,
      };

      copy[slotIndex] = {
        ...slot,
        sets: [...slot.sets, newSet],
      };
      return copy;
    });
  };

  const handleRemoveSetFromSlot = (slotIndex: number, setIndex: number) => {
    setSlots((prev) => {
      const copy = [...prev];
      const slot = copy[slotIndex]!;
      if (slot.sets.length <= 1) return prev; // Keep at least one set

      copy[slotIndex] = {
        ...slot,
        sets: slot.sets.filter((_, i) => i !== setIndex),
      };
      return copy;
    });
  };

  const handleUpdateSet = (slotIndex: number, setIndex: number, updates: Partial<EditableSet>) => {
    setSlots((prev) => {
      const copy = [...prev];
      const slot = copy[slotIndex]!;
      const updatedSets = [...slot.sets];
      updatedSets[setIndex] = {
        ...updatedSets[setIndex]!,
        ...updates,
      };
      copy[slotIndex] = {
        ...slot,
        sets: updatedSets,
      };
      return copy;
    });
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setErrorMessage('Dê um nome para a rotina.');
      return;
    }

    if (slots.length === 0) {
      setErrorMessage('Adicione pelo menos um exercício.');
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);

    try {
      const exerciseInputs = slots.map((s) => ({
        id: s.id,
        exerciseId: s.exerciseId,
        restSeconds: s.restSeconds,
        notes: s.notes,
        progressionStrategy: s.progressionStrategy ?? defaultProgressionStrategy,
        alternativeIds: s.alternativeIds,
        sets: s.sets.map((st) => ({
          type: st.type,
          targetLoad: st.targetLoad,
          targetReps: st.targetReps,
          minReps: st.minReps,
          maxReps: st.maxReps,
          targetRir: st.targetRir,
          restSeconds: st.restSeconds,
          notes: st.notes,
          ...techniqueOf(st),
        })),
      }));
      const groups = buildGroups(slots, routineToEdit?.groups ?? []);

      if (routineToEdit) {
        await routineService.updateRoutine(routineToEdit.id, {
          name: name.trim(),
          weekday: weekday || null,
          optional,
          notes: notes.trim(),
          defaultProgressionStrategy,
          exercises: exerciseInputs,
          groups,
        });
      } else {
        await routineService.createRoutine({
          name: name.trim(),
          weekday: weekday || undefined,
          optional,
          notes: notes.trim(),
          defaultProgressionStrategy,
          exercises: exerciseInputs,
          groups,
        });
      }

      onSaved();
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao salvar rotina.');
    } finally {
      setIsSaving(false);
    }
  };

  const returnToPickerTrigger = useRef(false);

  const setAll = (index: number, field: 'minReps' | 'maxReps' | 'holdSeconds', text: string) =>
    setSlots((current) =>
      current.map((slot, i) =>
        i === index
          ? {
              ...slot,
              sets: slot.sets.map((set) => ({
                ...set,
                [field]: text === '' ? undefined : Number(text),
              })),
            }
          : slot,
      ),
    );

  return (
    <>
      <Dialog
        isOpen={isOpen && !isExercisePickerOpen}
        className="tita-routine-editor"
        initialFocusSelector={
          returnToPickerTrigger.current ? '[data-testid="add-exercise-to-routine-btn"]' : undefined
        }
        onClose={onClose}
        title={routineToEdit ? 'Editar rotina' : 'Nova rotina'}
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={isSaving}>
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={isSaving} data-testid="save-routine-btn">
              {isSaving ? 'Salvando...' : 'Salvar rotina'}
            </Button>
          </>
        }
      >
        <div className="tita-editor">
          <Field
            label="Nome da rotina"
            placeholder="Ex.: Superior A"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <fieldset className="tita-weekday-picker" data-testid="routine-weekday-picker">
            <legend>Dia da semana</legend>
            <div className="tita-weekday-picker__options">
              {WEEKDAYS.map((day) => (
                <label key={day} className="tita-weekday-picker__choice">
                  <input
                    type="radio"
                    name="routine-weekday"
                    value={day}
                    checked={weekday === day}
                    onChange={() => {
                      setWeekday(day);
                      if (!routineToEdit && (day === 'SÁBADO' || day === 'DOMINGO'))
                        setOptional(true);
                    }}
                    aria-label={day[0] + day.slice(1).toLowerCase()}
                    data-testid={`routine-weekday-${day}`}
                  />
                  <span>{WEEKDAY_SHORT[day]}</span>
                </label>
              ))}
              <label className="tita-weekday-picker__choice tita-weekday-picker__choice--free">
                <input
                  type="radio"
                  name="routine-weekday"
                  value=""
                  checked={weekday === ''}
                  onChange={() => setWeekday('')}
                  data-testid="routine-weekday-none"
                />
                <span>Sem dia fixo</span>
              </label>
            </div>
          </fieldset>

          <section className="tita-editor__exercises">
            <h3>
              {slots.length === 0
                ? 'Exercícios'
                : `${slots.length} ${slots.length === 1 ? 'exercício' : 'exercícios'}`}
            </h3>
            <ol>
              {slots.map((slot, index) => {
                const timed = isTimedExercise(slot.exerciseId);
                return (
                  <li key={slot.id || index} data-testid={`routine-slot-${index + 1}`}>
                    <div className="tita-editor__slot">
                      <ExerciseThumb exerciseId={slot.exerciseId} />
                      <strong>{slot.exerciseName}</strong>
                      <AnchoredMenu label={`Opções de ${slot.exerciseName}`}>
                        {index > 0 && (
                          <button onClick={() => handleMoveSlot(index, 'up')}>Subir</button>
                        )}
                        {index < slots.length - 1 && (
                          <button onClick={() => handleMoveSlot(index, 'down')}>Descer</button>
                        )}
                        {index < slots.length - 1 && (
                          <button
                            onClick={() =>
                              setSlots((current) =>
                                current.map((item, i) =>
                                  i === index ? { ...item, joinsNext: !item.joinsNext } : item,
                                ),
                              )
                            }
                          >
                            {slot.joinsNext ? 'Separar do próximo' : 'Conjugar com o próximo'}
                          </button>
                        )}
                        <button onClick={() => handleRemoveSlot(index)}>Tirar da rotina</button>
                      </AnchoredMenu>
                    </div>
                    {slot.sets.map((set, setIndex) => (
                      <React.Fragment key={setIndex}>
                        <div className="tita-editor__set">
                          <span>{setIndex + 1}</span>
                          <label>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              aria-label={`Carga da série ${setIndex + 1} de ${slot.exerciseName}`}
                              value={set.targetLoad ?? ''}
                              onChange={(e) =>
                                handleUpdateSet(index, setIndex, {
                                  targetLoad: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                            />
                            kg
                          </label>
                          <label>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              aria-label={`${timed ? 'Segundos' : 'Repetições'} da série ${setIndex + 1} de ${slot.exerciseName}`}
                              value={set.targetReps ?? ''}
                              disabled={TO_FAILURE.includes(set.type) || Boolean(set.cluster)}
                              placeholder={TO_FAILURE.includes(set.type) ? 'falha' : undefined}
                              onChange={(e) =>
                                handleUpdateSet(index, setIndex, {
                                  targetReps: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                            />
                            {timed ? 's' : 'reps'}
                          </label>
                          <select
                            value={set.type}
                            aria-label={`Tipo da série ${setIndex + 1}`}
                            onChange={(e) =>
                              handleUpdateSet(index, setIndex, {
                                drops: undefined,
                                cluster: undefined,
                                ...withType(set, e.target.value as SetType),
                              })
                            }
                          >
                            {SET_TYPES.map((type) => (
                              <option key={type} value={type}>
                                {SET_TYPE_LABELS[type]}
                              </option>
                            ))}
                            {!SET_TYPES.includes(set.type) && (
                              <option value={set.type}>{SET_TYPE_LABELS[set.type]}</option>
                            )}
                          </select>
                          {slot.sets.length > 1 ? (
                            <button
                              type="button"
                              className="tita-icon-button"
                              aria-label={`Remover série ${setIndex + 1} de ${slot.exerciseName}`}
                              onClick={() => handleRemoveSetFromSlot(index, setIndex)}
                            >
                              <CrossIcon size={18} />
                            </button>
                          ) : (
                            <span />
                          )}
                        </div>
                        {(set.drops || set.cluster) && (
                          <div className="tita-editor__technique">
                            {set.drops && (
                              <label>
                                Quedas de carga
                                <select
                                  value={set.drops.length}
                                  onChange={(event) =>
                                    handleUpdateSet(index, setIndex, {
                                      drops: Array.from(
                                        { length: Number(event.target.value) },
                                        (_, i) => set.drops?.[i] ?? {},
                                      ),
                                    })
                                  }
                                >
                                  {[1, 2, 3, 4].map((count) => (
                                    <option key={count}>{count}</option>
                                  ))}
                                </select>
                              </label>
                            )}
                            {set.cluster &&
                              (
                                [
                                  ['blocks', 'Blocos'],
                                  ['reps', 'Reps por bloco'],
                                  ['restSeconds', 'Pausa (s)'],
                                ] as const
                              ).map(([field, label]) => (
                                <label key={field}>
                                  {label}
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min="1"
                                    value={set.cluster![field] || ''}
                                    onChange={(event) =>
                                      handleUpdateSet(index, setIndex, {
                                        cluster: {
                                          ...set.cluster!,
                                          [field]: Number(event.target.value),
                                        },
                                      })
                                    }
                                  />
                                </label>
                              ))}
                            {set.drops && <p>{formatGoal(set)}</p>}
                          </div>
                        )}
                      </React.Fragment>
                    ))}
                    {slot.joinsNext && index < slots.length - 1 && (
                      <p className="tita-editor__joined">Conjugado com o próximo, sem descanso.</p>
                    )}
                    <div className="tita-editor__slot-actions">
                      <Button
                        variant="ghost"
                        onClick={() => handleAddSetToSlot(index)}
                        leftIcon={<PlusIcon size={18} />}
                      >
                        Mais uma série
                      </Button>
                      <details>
                        <summary>Faixa de repetições e descanso</summary>
                        <div className="tita-editor__range">
                          {(
                            [
                              ['minReps', 'Mínimo de reps', 100],
                              ['maxReps', 'Máximo de reps', 100],
                              ['holdSeconds', 'Segurar na contração (s)', 60],
                            ] as const
                          ).map(([field, label, max]) => (
                            <label key={field}>
                              {label}
                              <input
                                type="number"
                                inputMode="numeric"
                                min="0"
                                max={max}
                                value={slot.sets[0]?.[field] ?? ''}
                                onChange={(event) => setAll(index, field, event.target.value)}
                              />
                            </label>
                          ))}
                          <label>
                            Descanso (s)
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              step="15"
                              value={slot.restSeconds}
                              onChange={(event) => {
                                const restSeconds = Number(event.target.value) || 0;
                                setSlots((current) =>
                                  current.map((item, i) =>
                                    i === index
                                      ? {
                                          ...item,
                                          restSeconds,
                                          sets: item.sets.map((set) => ({ ...set, restSeconds })),
                                        }
                                      : item,
                                  ),
                                );
                              }}
                            />
                          </label>
                        </div>
                      </details>
                    </div>
                  </li>
                );
              })}
            </ol>
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                returnToPickerTrigger.current = true;
                setIsExercisePickerOpen(true);
              }}
              data-testid="add-exercise-to-routine-btn"
              leftIcon={<PlusIcon size={20} />}
            >
              Adicionar exercícios
            </Button>
          </section>

          <label className="tita-editor__check">
            <input
              type="checkbox"
              checked={optional}
              onChange={(event) => setOptional(event.target.checked)}
              data-testid="routine-optional-checkbox"
            />
            Rotina opcional, fora da meta semanal
          </label>

          <Field
            label="Observações"
            placeholder="Ex.: aquecer os ombros antes do supino"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          {errorMessage && <StatusBanner type="error" message={errorMessage} />}
        </div>
      </Dialog>

      <ExercisePicker
        isOpen={isOpen && isExercisePickerOpen}
        onClose={() => setIsExercisePickerOpen(false)}
        onConfirm={handlePick}
        excludedIds={slots.map((slot) => slot.exerciseId)}
      />
    </>
  );
};
