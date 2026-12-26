import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { Routine } from '../../domain/entities/routine.js';
import type { Program } from '../../domain/entities/program.js';
import { ProgressionStrategyType } from '../../domain/enums/progression-strategy-type.js';
import { RoutineService } from '../../services/routine-service.js';
import { TemplateService } from '../../services/template-service.js';
import { ExerciseLibraryService } from '../../services/exercise-library-service.js';
import { builtinRoutineName } from '../../data/builtin-display.js';
import { IdbProgramRepository } from '../../repositories/indexeddb/idb-program-repository.js';
import { ActiveWorkoutService } from '../../services/active-workout-service.js';
import { startRoutineWorkout } from '../../services/start-routine-workout.js';
import { getAppDatabase } from '../../services/db-provider.js';
import { generateId } from '../../domain/common/id.js';
import {
  WEEKDAY_LABELS,
  WEEKDAY_SHORT,
  inferWeekdayFromRoutineName,
  isOptionalRoutine,
  localWeekday,
  routineDisplayTitle,
  sortRoutinesByWeekday,
} from '../../domain/weekday.js';
import { exportProgramToShareableJson } from '../../backup/program-sharing.js';
import {
  Button,
  EmptyState,
  LoadingFallback,
  PlusIcon,
  StatusBanner,
} from '../../ui/components/index.js';
import { createProgramLink } from '../../backup/program-link.js';
import { isNativePlatform } from '../../platform/platform-detector.js';
import { saveOrShareFile } from '../../platform/save-file.js';
import { useImport } from '../import/ImportProvider.js';
import { APP_VERSION } from '../../version.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { AnchoredMenu } from '../../ui/components/AnchoredMenu.js';
import { PlayIcon } from '../../ui/components/icons.js';
import './routines.css';
import { RoutineEditorDialog } from './RoutineEditorDialog.js';
import { TemplateBrowserDialog } from './TemplateBrowserDialog.js';

/** Dentro do aplicativo instalado o endereço é local e não serve para outra pessoa. */
const PUBLIC_ORIGIN = 'https://tita.jorgetavares.dev';

export const RoutinesView: React.FC = () => {
  const navigate = useNavigate();
  const { pickFile, version } = useImport();
  const [params, setParams] = useSearchParams();

  const routineService = useMemo(() => new RoutineService(), []);
  const templateService = useMemo(() => new TemplateService(), []);
  const libraryService = useMemo(() => new ExerciseLibraryService(), []);

  const today = localWeekday(new Date());
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [templateRefs, setTemplateRefs] = useState<Record<string, string>>({});
  const [exercisesMap, setExercisesMap] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = useState<'active' | 'archived'>('active');
  const [isLoading, setIsLoading] = useState(true);

  // Dialog controls
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [routineToEdit, setRoutineToEdit] = useState<Routine | null>(null);
  const [isTemplateBrowserOpen, setIsTemplateBrowserOpen] = useState(params.has('fichas'));
  const [startingRoutineId, setStartingRoutineId] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [showOrganizer, setShowOrganizer] = useState(false);
  const [excludedSuggestionIds, setExcludedSuggestionIds] = useState<string[]>([]);
  const [organizing, setOrganizing] = useState(false);

  const weekdaySuggestions = routines
    .filter((routine) => !routine.weekday && !routine.deletedAt)
    .map((routine) => ({ routine, day: inferWeekdayFromRoutineName(routine.name) }))
    .filter(
      (item): item is { routine: Routine; day: NonNullable<typeof item.day> } => item.day !== null,
    );

  const applyWeekdaySuggestions = async () => {
    setOrganizing(true);
    try {
      for (const { routine, day } of weekdaySuggestions) {
        if (!excludedSuggestionIds.includes(routine.id)) {
          await routineService.updateRoutine(routine.id, { weekday: day });
        }
      }
      setShowOrganizer(false);
      setExcludedSuggestionIds([]);
      await loadData();
    } catch (error) {
      setShareNotice(
        error instanceof Error ? error.message : 'Não foi possível organizar as rotinas.',
      );
      await loadData();
    } finally {
      setOrganizing(false);
    }
  };

  // A lista some na troca: senão, por um instante, "Excluir de vez" valeria para uma rotina ativa.
  const showTab = (tab: typeof activeTab) => {
    setRoutines([]);
    setIsLoading(true);
    setActiveTab(tab);
  };

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      await libraryService.initialize();
      const allEx = await libraryService.getExercises();
      const exMap: Record<string, string> = {};
      for (const ex of allEx) {
        exMap[ex.id] = ex.name;
      }
      setExercisesMap(exMap);

      const list = await routineService.getRoutines({
        includeArchived: activeTab === 'archived',
      });
      const programs = await new IdbProgramRepository(getAppDatabase()).getAll();
      setTemplateRefs(
        Object.fromEntries(
          programs
            .filter((program) => program.templateRef)
            .map((program) => [program.id, program.templateRef!]),
        ),
      );

      if (activeTab === 'archived') {
        setRoutines(list.filter((r) => Boolean(r.deletedAt)));
      } else {
        setRoutines(list.filter((r) => !r.deletedAt));
      }
    } catch (err) {
      console.error('Erro ao carregar rotinas:', err);
    } finally {
      setIsLoading(false);
    }
  }, [routineService, libraryService, activeTab]);

  useEffect(() => {
    loadData();
  }, [loadData, version]);

  // Handlers
  const handleOpenCreate = () => {
    setRoutineToEdit(null);
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (routine: Routine) => {
    setRoutineToEdit(routine);
    setIsEditorOpen(true);
  };

  const handleDuplicate = async (routine: Routine) => {
    try {
      await routineService.duplicateRoutine(routine.id);
      loadData();
    } catch (err) {
      setShareNotice(err instanceof Error ? err.message : 'Erro ao duplicar rotina.');
    }
  };

  const handleArchive = async (routine: Routine) => {
    try {
      await routineService.archiveRoutine(routine.id);
      loadData();
    } catch (err) {
      setShareNotice(err instanceof Error ? err.message : 'Erro ao arquivar rotina.');
    }
  };

  const handleRestore = async (routine: Routine) => {
    try {
      await routineService.restoreRoutine(routine.id);
      loadData();
    } catch (err) {
      setShareNotice(err instanceof Error ? err.message : 'Erro ao restaurar rotina.');
    }
  };

  const handleDeletePermanently = async (routine: Routine) => {
    if (
      window.confirm(`Tem certeza que deseja excluir permanentemente a rotina "${routine.name}"?`)
    ) {
      try {
        await routineService.deleteRoutine(routine.id);
        loadData();
      } catch (err) {
        setShareNotice(err instanceof Error ? err.message : 'Erro ao excluir rotina.');
      }
    }
  };

  /** Uma rotina ou a semana toda, no formato que o app sabe ler de volta. */
  const toShareable = async (selected: readonly Routine[], kind: 'routine' | 'program') => {
    const used = new Set(
      selected.flatMap(({ exercises }) => exercises.map((slot) => slot.exerciseId)),
    );
    const exercises = (await libraryService.getExercises()).filter(({ id }) => used.has(id));
    const now = new Date().toISOString();
    const first = selected[0]!;
    const base = { schemaVersion: 1, createdAt: now, updatedAt: now };
    const programId = generateId('prog');
    const program: Program = {
      ...base,
      id: programId,
      name: kind === 'program' ? 'Treino da semana' : first.name,
      description: kind === 'program' ? undefined : first.notes,
      progressionStrategy:
        first.defaultProgressionStrategy ?? ProgressionStrategyType.DOUBLE_PROGRESSION,
      durationWeeks: 4,
      daysPerWeek: selected.filter((item) => item.weekday && !isOptionalRoutine(item)).length,
      active: true,
      weeks: [
        {
          ...base,
          id: generateId('week'),
          programId,
          weekNumber: 1,
          routineIds: selected.map(({ id }) => id),
        },
      ],
    };
    return exportProgramToShareableJson(program, selected, exercises, APP_VERSION, kind);
  };

  const handleExportRoutine = async (routine: Routine, wholeWeek = false) => {
    try {
      const kind = wholeWeek ? 'program' : 'routine';
      const json = await toShareable(wholeWeek ? sortRoutinesByWeekday(routines) : [routine], kind);
      const slug =
        routine.name
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '') || 'rotina';
      await saveOrShareFile(
        wholeWeek ? 'tita-treino-da-semana.json' : `${slug}-rotina.json`,
        json,
        wholeWeek ? 'Treino da semana' : routine.name,
      );
      setShareNotice(wholeWeek ? 'Treino da semana salvo.' : `Rotina "${routine.name}" salva.`);
    } catch {
      setShareNotice('O arquivo não foi salvo.');
    }
  };

  const handleCopyLink = async () => {
    try {
      const json = await toShareable(sortRoutinesByWeekday(routines), 'program');
      const link = await createProgramLink(
        isNativePlatform() ? PUBLIC_ORIGIN : window.location.origin,
        json,
      );
      await navigator.clipboard.writeText(link);
      setShareNotice('Link copiado. O treino vai dentro dele, sem passar por servidor.');
    } catch {
      setShareNotice('O link não foi copiado. Salve o treino em arquivo e mande o arquivo.');
    }
  };

  const handleStartWorkout = async (routine: Routine) => {
    setStartingRoutineId(routine.id);
    try {
      const db = getAppDatabase();
      if (!db.isOpen()) {
        await db.open();
      }
      const workoutService = new ActiveWorkoutService(db);

      const result = await startRoutineWorkout(routine, workoutService, libraryService);
      if (result.type === 'failed') throw result.error;
      if (result.type === 'mustResume')
        throw new Error(
          'Você já tem um treino aberto. Finalize ou descarte antes de começar outro.',
        );

      navigate('/');
    } catch (err) {
      setShareNotice(err instanceof Error ? err.message : 'Erro ao iniciar treino da rotina.');
      setStartingRoutineId(null);
    }
  };

  return (
    <div className="tita-routines">
      <header className="tita-routines__head">
        <h1 className="tita-page-title">
          {activeTab === 'active' ? 'Rotinas' : 'Rotinas arquivadas'}
        </h1>
        {(routines.length > 0 || activeTab === 'archived') && (
          <div>
            <AnchoredMenu
              label="Mais opções de rotinas"
              trigger={<span data-testid="routine-more-actions">Mais opções</span>}
            >
              <button
                onClick={() => setIsTemplateBrowserOpen(true)}
                data-testid="open-templates-btn"
              >
                Fichas prontas
              </button>
              <button onClick={pickFile} data-testid="import-routine-btn">
                Trazer treino de arquivo
              </button>
              {routines.length > 0 && activeTab === 'active' && (
                <>
                  <button onClick={() => void handleCopyLink()} data-testid="copy-week-link-btn">
                    Copiar link do treino
                  </button>
                  <button
                    onClick={() => void handleExportRoutine(routines[0]!, true)}
                    data-testid="export-week-btn"
                  >
                    Salvar treino em arquivo
                  </button>
                </>
              )}
              <button
                onClick={() => showTab(activeTab === 'active' ? 'archived' : 'active')}
                data-testid={
                  activeTab === 'active' ? 'tab-archived-routines' : 'tab-active-routines'
                }
              >
                {activeTab === 'active' ? 'Ver arquivadas' : 'Ver ativas'}
              </button>
            </AnchoredMenu>
            <Button
              variant="secondary"
              onClick={handleOpenCreate}
              data-testid="create-routine-btn"
              leftIcon={<PlusIcon size={18} />}
            >
              Nova rotina
            </Button>
          </div>
        )}
      </header>

      {activeTab === 'active' && weekdaySuggestions.length > 0 && (
        <section className="tita-routine-organizer" aria-label="Organizar suas rotinas">
          <div className="tita-routine-organizer__intro">
            <div>
              <strong>Organizar suas rotinas</strong>
              <p>
                Achei o dia da semana no nome de {weekdaySuggestions.length}{' '}
                {weekdaySuggestions.length === 1 ? 'rotina' : 'rotinas'}. Quer usar?
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowOrganizer((value) => !value)}
              aria-expanded={showOrganizer}
              data-testid="review-weekday-suggestions"
            >
              {showOrganizer ? 'Ocultar' : 'Revisar'}
            </Button>
          </div>
          {showOrganizer && (
            <div className="tita-routine-organizer__review">
              {weekdaySuggestions.map(({ routine, day }) => (
                <label key={routine.id} className="tita-routine-organizer__row">
                  <input
                    type="checkbox"
                    checked={!excludedSuggestionIds.includes(routine.id)}
                    onChange={() =>
                      setExcludedSuggestionIds((ids) =>
                        ids.includes(routine.id)
                          ? ids.filter((id) => id !== routine.id)
                          : [...ids, routine.id],
                      )
                    }
                    data-testid={`weekday-suggestion-${routine.id}`}
                  />
                  <span>{WEEKDAY_SHORT[day]}</span>
                  <span>{routine.name}</span>
                </label>
              ))}
              <Button
                variant="primary"
                size="sm"
                disabled={
                  organizing ||
                  weekdaySuggestions.every(({ routine }) =>
                    excludedSuggestionIds.includes(routine.id),
                  )
                }
                onClick={() => void applyWeekdaySuggestions()}
                data-testid="apply-weekday-suggestions"
              >
                {organizing ? 'Aplicando...' : 'Aplicar dias selecionados'}
              </Button>
            </div>
          )}
        </section>
      )}

      {shareNotice && (
        <StatusBanner
          type="info"
          message={shareNotice}
          onDismiss={() => setShareNotice(null)}
          testId="share-notice-banner"
        />
      )}

      {isLoading && routines.length === 0 ? (
        <LoadingFallback message="Carregando rotinas..." />
      ) : routines.length === 0 ? (
        activeTab === 'active' ? (
          <EmptyState
            exerciseId="00000000-0000-4000-8000-000000000001"
            title="Escolha uma ficha e mude o que quiser"
            description="As fichas prontas já têm dias, exercícios e séries. Depois é só trocar o que não serve para você."
            action={{
              label: 'Ver fichas prontas',
              onClick: () => setIsTemplateBrowserOpen(true),
              testId: 'open-templates-btn',
            }}
          >
            <button
              type="button"
              className="tita-link"
              onClick={handleOpenCreate}
              data-testid="create-routine-btn"
            >
              Montar do zero
            </button>
            <button
              type="button"
              className="tita-link"
              onClick={() => showTab('archived')}
              data-testid="tab-archived-routines"
            >
              Ver arquivadas
            </button>
          </EmptyState>
        ) : (
          <EmptyState
            title="Nenhuma rotina arquivada"
            description="Rotinas arquivadas saem da lista, mas o histórico delas continua."
            action={{
              label: 'Ver ativas',
              onClick: () => showTab('active'),
              testId: 'tab-active-routines',
            }}
          />
        )
      ) : (
        <ul
          className="tita-routines__list"
          data-testid="routines-grid"
          data-count={Math.min(routines.length, 6)}
        >
          {sortRoutinesByWeekday(routines).map((routine) => {
            const title = routineDisplayTitle(
              builtinRoutineName(templateRefs[routine.programId ?? ''], routine.name),
              routine.weekday,
            );
            const totalSets = routine.exercises.reduce((sum, slot) => sum + slot.sets.length, 0);
            return (
              <li
                key={routine.id}
                data-testid={`routine-card-${routine.id}`}
                data-today={(activeTab === 'active' && routine.weekday === today) || undefined}
              >
                <div className="tita-routine-card__head">
                  <div>
                    {routine.weekday && (
                      <p className="tita-routine-card__day">{WEEKDAY_LABELS[routine.weekday]}</p>
                    )}
                    <h3>{title}</h3>
                    <p>
                      {routine.exercises.length}{' '}
                      {routine.exercises.length === 1 ? 'exercício' : 'exercícios'}, {totalSets}{' '}
                      {totalSets === 1 ? 'série' : 'séries'}
                      {isOptionalRoutine(routine) && ', opcional'}
                    </p>
                  </div>
                  <AnchoredMenu label={`Opções de ${title}`}>
                    {activeTab === 'active' ? (
                      <>
                        <button
                          onClick={() => void handleDuplicate(routine)}
                          data-testid={`duplicate-routine-btn-${routine.id}`}
                        >
                          Duplicar
                        </button>
                        <button
                          onClick={() => void handleExportRoutine(routine)}
                          data-testid={`export-routine-btn-${routine.id}`}
                        >
                          Salvar em arquivo
                        </button>
                        <button
                          onClick={() => void handleArchive(routine)}
                          data-testid={`archive-routine-btn-${routine.id}`}
                        >
                          Arquivar
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => void handleDeletePermanently(routine)}
                        data-testid={`delete-routine-btn-${routine.id}`}
                      >
                        Excluir de vez
                      </button>
                    )}
                  </AnchoredMenu>
                </div>
                {routine.groups?.length ? (
                  <p className="tita-routine-card__notes">
                    {routine.groups.length === 1
                      ? 'Tem 1 conjugado'
                      : `Tem ${routine.groups.length} conjugados`}
                  </p>
                ) : null}
                {routine.notes && <p className="tita-routine-card__notes">{routine.notes}</p>}
                <ol tabIndex={0} aria-label={`Exercícios de ${routine.name}`}>
                  {routine.exercises.map((slot) => (
                    <li key={slot.id}>
                      <ExerciseThumb exerciseId={slot.exerciseId} />
                      <span>{exercisesMap[slot.exerciseId] || 'Exercício'}</span>
                    </li>
                  ))}
                </ol>
                <div className="tita-routine-card__actions">
                  {activeTab === 'active' ? (
                    <>
                      <Button
                        variant={routine.weekday === today ? 'primary' : 'secondary'}
                        onClick={() => void handleStartWorkout(routine)}
                        disabled={startingRoutineId === routine.id}
                        data-testid={`start-routine-btn-${routine.id}`}
                        leftIcon={<PlayIcon size={18} />}
                      >
                        {startingRoutineId === routine.id ? 'Abrindo...' : 'Começar'}
                      </Button>
                      <button
                        type="button"
                        className="tita-link"
                        onClick={() => handleOpenEdit(routine)}
                        data-testid={`edit-routine-btn-${routine.id}`}
                      >
                        Editar
                      </button>
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      onClick={() => void handleRestore(routine)}
                      data-testid={`restore-routine-btn-${routine.id}`}
                    >
                      Restaurar
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Routine Editor Dialog */}
      <RoutineEditorDialog
        isOpen={isEditorOpen}
        onClose={() => setIsEditorOpen(false)}
        routineToEdit={routineToEdit}
        onSaved={loadData}
        routineService={routineService}
      />

      {/* Template Browser Dialog */}
      <TemplateBrowserDialog
        isOpen={isTemplateBrowserOpen}
        onClose={() => {
          setIsTemplateBrowserOpen(false);
          if (params.has('fichas')) setParams({}, { replace: true });
        }}
        templateService={templateService}
        onTemplateCloned={() => {
          loadData();
          showTab('active');
        }}
      />
    </div>
  );
};
