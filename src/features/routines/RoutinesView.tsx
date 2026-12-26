import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { IntelligenceAction } from '../intelligence/IntelligenceAction.js';
import { HelpAction } from '../intelligence/HelpAction.js';
import { routineSummary } from '../../intelligence/summaries.js';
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
  WEEKDAY_SHORT,
  inferWeekdayFromRoutineName,
  isOptionalRoutine,
  routineDisplayTitle,
  sortRoutinesByWeekday,
} from '../../domain/weekday.js';
import { preflightImport, executeImport } from '../../backup/backup-importer.js';
import { takeIncomingShare } from '../../platform/incoming-share.js';
import { takeNativeIncomingJson } from '../../platform/native-incoming-json.js';
import {
  exportProgramToShareableJson,
  importShareableProgram,
  validateShareableProgram,
} from '../../backup/program-sharing.js';
import { fileShareAdapter } from '../../platform/index.js';
import {
  Button,
  Dialog,
  EmptyState,
  LoadingFallback,
  PlusIcon,
  StatusBanner,
} from '../../ui/components/index.js';
import { APP_VERSION } from '../../version.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { AnchoredMenu } from '../../ui/components/AnchoredMenu.js';
import { PlayIcon } from '../../ui/components/icons.js';
import './routines.css';
import { RoutineEditorDialog } from './RoutineEditorDialog.js';
import { TemplateBrowserDialog } from './TemplateBrowserDialog.js';
import { DiscoveryWizardDialog } from './DiscoveryWizardDialog.js';

export const RoutinesView: React.FC = () => {
  const navigate = useNavigate();

  const routineService = useMemo(() => new RoutineService(), []);
  const templateService = useMemo(() => new TemplateService(), []);
  const libraryService = useMemo(() => new ExerciseLibraryService(), []);

  const [routines, setRoutines] = useState<Routine[]>([]);
  const [templateRefs, setTemplateRefs] = useState<Record<string, string>>({});
  const [exercisesMap, setExercisesMap] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = useState<'active' | 'archived'>('active');
  const [isLoading, setIsLoading] = useState(true);

  // Dialog controls
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [routineToEdit, setRoutineToEdit] = useState<Routine | null>(null);
  const [isTemplateBrowserOpen, setIsTemplateBrowserOpen] = useState(false);
  const [isDiscoveryOpen, setIsDiscoveryOpen] = useState(false);
  const [startingRoutineId, setStartingRoutineId] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [showOrganizer, setShowOrganizer] = useState(false);
  const [excludedSuggestionIds, setExcludedSuggestionIds] = useState<string[]>([]);
  const [organizing, setOrganizing] = useState(false);
  const [pendingImport, setPendingImport] = useState<{ name: string; text: string } | null>(null);
  const [importPreview, setImportPreview] = useState<{
    valid: boolean;
    type: string;
    errors: readonly string[];
  } | null>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);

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
  }, [loadData]);

  useEffect(() => {
    let mounted = true;
    let receivingNative = false;
    const receiveNative = () => {
      if (receivingNative) return;
      receivingNative = true;
      void takeNativeIncomingJson()
        .then((incoming) => {
          if (!mounted || !incoming) return;
          if (incoming.error) setShareNotice(incoming.error);
          else if (incoming.text !== undefined)
            setPendingImport({ name: incoming.name ?? 'arquivo.json', text: incoming.text });
        })
        .catch(() => {
          if (mounted) setShareNotice('Não foi possível receber o arquivo compartilhado.');
        })
        .finally(() => {
          receivingNative = false;
        });
    };
    window.addEventListener('tita-native-json-received', receiveNative);
    receiveNative();
    if (new URLSearchParams(window.location.search).has('shareError'))
      setShareNotice('Arquivo compartilhado inválido ou maior que 5 MB. Use Importar arquivo.');
    void takeIncomingShare()
      .then((incoming) => {
        if (mounted && incoming) setPendingImport(incoming);
      })
      .catch(() => {
        if (mounted)
          setShareNotice('Não foi possível receber o arquivo compartilhado. Use Importar arquivo.');
      });
    const launchWindow = window as Window & {
      launchQueue?: {
        setConsumer: (
          consumer: (params: { files: Array<{ getFile: () => Promise<File> }> }) => void,
        ) => void;
      };
    };
    launchWindow.launchQueue?.setConsumer((params) => {
      void params.files[0]?.getFile().then(async (file) => {
        if (mounted) {
          if (!file.name.toLowerCase().endsWith('.json') || file.size > 5_000_000)
            setShareNotice('Selecione um JSON de até 5 MB.');
          else setPendingImport({ name: file.name, text: await file.text() });
        }
      });
    });
    return () => {
      mounted = false;
      window.removeEventListener('tita-native-json-received', receiveNative);
    };
  }, []);

  useEffect(() => {
    if (!pendingImport) {
      setImportPreview(null);
      return;
    }
    let mounted = true;
    const program = validateShareableProgram(pendingImport.text);
    if (program.valid && program.shareable) {
      setImportPreview({
        valid: true,
        type: program.shareable.kind === 'routine' ? 'Rotina Titã' : 'Programa Titã',
        errors: [],
      });
    } else {
      setImportPreview(null);
      void (async () => {
        const db = getAppDatabase();
        if (!db.isOpen()) await db.open();
        const backup = await preflightImport(db, pendingImport.text);
        if (mounted)
          setImportPreview({
            valid: backup.valid,
            type: backup.sourceFormat === 'legacy-v1' ? 'Backup da versão antiga' : 'Backup Titã',
            errors: backup.valid ? [] : [...program.errors, ...backup.errors],
          });
      })().catch((error: unknown) => {
        if (mounted)
          setImportPreview({
            valid: false,
            type: 'JSON inválido',
            errors: [error instanceof Error ? error.message : 'Falha ao validar JSON.'],
          });
      });
    }
    return () => {
      mounted = false;
    };
  }, [pendingImport]);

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

  const handleExportRoutine = async (routine: Routine, wholeWeek = false) => {
    try {
      const allExercises = await libraryService.getExercises();
      const selectedRoutines = wholeWeek ? sortRoutinesByWeekday(routines) : [routine];
      const usedExerciseIds = new Set(
        selectedRoutines.flatMap((item) => item.exercises.map((slot) => slot.exerciseId)),
      );
      const usedExercises = allExercises.filter((exercise) => usedExerciseIds.has(exercise.id));
      const now = new Date().toISOString();
      const programId = generateId('prog');
      const programWrapper: Program = {
        id: programId,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        name: wholeWeek ? 'Programa semanal' : routine.name,
        description: wholeWeek ? 'Rotinas da semana' : (routine.notes ?? 'Ficha de treino'),
        progressionStrategy:
          routine.defaultProgressionStrategy ?? ProgressionStrategyType.DOUBLE_PROGRESSION,
        durationWeeks: 4,
        daysPerWeek: selectedRoutines.filter((item) => item.weekday && !isOptionalRoutine(item))
          .length,
        active: true,
        weeks: [
          {
            id: generateId('week'),
            programId,
            schemaVersion: 1,
            createdAt: now,
            updatedAt: now,
            weekNumber: 1,
            routineIds: selectedRoutines.map((item) => item.id),
          },
        ],
      };
      const json = exportProgramToShareableJson(
        programWrapper,
        selectedRoutines,
        usedExercises,
        APP_VERSION,
        wholeWeek ? 'program' : 'routine',
      );
      const blob = new Blob([json], { type: 'application/json' });
      const slug =
        routine.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '') || 'ficha';
      const fileName = wholeWeek ? 'tita-programa-semanal.json' : `${slug}-rotina.json`;
      const result = await fileShareAdapter.shareFile({
        fileName,
        blob,
        text: `Ficha de Treino: ${routine.name}`,
      });
      if (result.method !== 'native-share' && result.method !== 'web-share') {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      }
      setShareNotice(
        wholeWeek ? 'Programa semanal exportado.' : `Rotina "${routine.name}" exportada.`,
      );
    } catch (err) {
      setShareNotice(err instanceof Error ? err.message : 'Erro ao exportar ficha.');
    }
  };

  const handleImportRoutineFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (!file.name.toLowerCase().endsWith('.json') || file.size > 5_000_000)
        throw new Error('Selecione um JSON de até 5 MB.');
      setPendingImport({ name: file.name, text: await file.text() });
    } catch (err) {
      setShareNotice(err instanceof Error ? err.message : 'Erro ao importar ficha.');
    } finally {
      if (importFileInputRef.current) importFileInputRef.current.value = '';
    }
  };

  const confirmImport = async () => {
    if (!pendingImport || !importPreview?.valid) return;
    try {
      const db = getAppDatabase();
      if (!db.isOpen()) await db.open();
      await libraryService.initialize();
      const program = validateShareableProgram(pendingImport.text);
      if (program.valid && program.shareable) {
        const result = await importShareableProgram(db, program.shareable);
        setShareNotice(`${result.routineIds.length} rotina(s) importada(s).`);
      } else {
        const backup = await preflightImport(db, pendingImport.text);
        if (!backup.valid || !backup.backup)
          throw new Error([...program.errors, ...backup.errors].join('; '));
        const result = await executeImport(db, backup.backup, { mode: 'merge_keep_existing' });
        if (!result.success) throw new Error(result.error ?? 'Falha ao importar backup.');
        setShareNotice('Backup importado. O que já estava no aparelho continua igual.');
      }
      setPendingImport(null);
      await loadData();
    } catch (err) {
      setShareNotice(err instanceof Error ? err.message : 'Erro ao importar JSON.');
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
        <h1 className="tita-page-title">Rotinas</h1>
        <div>
          <AnchoredMenu
            label="Mais opções de rotinas"
            trigger={<span data-testid="routine-more-actions">Mais opções</span>}
          >
            <button onClick={() => setIsDiscoveryOpen(true)} data-testid="open-discovery-btn">
              Ajudar a escolher uma ficha
            </button>
            <button
              onClick={() => importFileInputRef.current?.click()}
              data-testid="import-routine-btn"
            >
              Importar arquivo
            </button>
            {routines.length > 0 && activeTab === 'active' && (
              <button
                onClick={() => void handleExportRoutine(routines[0]!, true)}
                data-testid="export-week-btn"
              >
                Exportar a semana
              </button>
            )}
          </AnchoredMenu>
          <Button
            variant="secondary"
            onClick={() => setIsTemplateBrowserOpen(true)}
            data-testid="open-templates-btn"
          >
            Fichas prontas
          </Button>
          <Button
            onClick={handleOpenCreate}
            data-testid="create-routine-btn"
            leftIcon={<PlusIcon size={18} />}
          >
            Nova rotina
          </Button>
        </div>
        <input
          ref={importFileInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={handleImportRoutineFile}
          data-testid="import-routine-file-input"
        />
      </header>

      <Dialog
        isOpen={Boolean(pendingImport)}
        onClose={() => setPendingImport(null)}
        title="Importar arquivo"
        footer={
          <div style={{ display: 'flex', gap: 'var(--tita-space-2)' }}>
            <Button variant="secondary" onClick={() => setPendingImport(null)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={!importPreview?.valid}
              onClick={() => void confirmImport()}
              data-testid="confirm-json-import"
            >
              Confirmar importação
            </Button>
          </div>
        }
      >
        <p>
          <strong>Arquivo:</strong> {pendingImport?.name}
        </p>
        <p>
          <strong>Tipo:</strong> {importPreview?.type ?? 'Validando…'}
        </p>
        {importPreview?.errors.map((error) => (
          <p role="alert" key={error}>
            {error}
          </p>
        ))}
        <p>Nada do que já está no aparelho é substituído.</p>
      </Dialog>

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
                {organizing ? 'Aplicando…' : 'Aplicar dias selecionados'}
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

      <div className="tita-segmented" role="tablist" aria-label="Rotinas ativas ou arquivadas">
        {(
          [
            ['active', 'Ativas'],
            ['archived', 'Arquivadas'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            aria-pressed={undefined}
            onClick={() => setActiveTab(id)}
            data-testid={`tab-${id}-routines`}
          >
            {label}
          </button>
        ))}
      </div>

      {isLoading && routines.length === 0 ? (
        <LoadingFallback message="Carregando rotinas..." />
      ) : routines.length === 0 ? (
        <EmptyState
          title={
            activeTab === 'active' ? 'Nenhuma rotina criada ainda' : 'Nenhuma rotina arquivada'
          }
          description={
            activeTab === 'active'
              ? 'Monte a sua escolhendo os exercícios, ou comece por uma ficha pronta e mude o que quiser.'
              : 'Rotinas arquivadas saem da lista, mas o histórico delas continua.'
          }
          actionLabel={activeTab === 'active' ? 'Criar rotina' : undefined}
          onAction={activeTab === 'active' ? handleOpenCreate : undefined}
        />
      ) : (
        <ul className="tita-routines__list" data-testid="routines-grid">
          {routines.map((routine) => {
            const title = routineDisplayTitle(
              builtinRoutineName(templateRefs[routine.programId ?? ''], routine.name),
              routine.weekday,
            );
            const totalSets = routine.exercises.reduce((sum, slot) => sum + slot.sets.length, 0);
            return (
              <li key={routine.id} data-testid={`routine-card-${routine.id}`}>
                <div className="tita-routine-card__head">
                  <div>
                    <h3>{title}</h3>
                    <p>
                      {routine.weekday && `${WEEKDAY_SHORT[routine.weekday]}, `}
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
                          Exportar
                        </button>
                        <button
                          onClick={() => void handleArchive(routine)}
                          data-testid={`archive-routine-btn-${routine.id}`}
                        >
                          Arquivar
                        </button>
                        <HelpAction
                          screen="routine"
                          getContext={async () => {
                            const summary = routineSummary(
                              routine,
                              await libraryService.getExercises(),
                            );
                            return {
                              ...summary,
                              data: {
                                ...summary.data,
                                strategy: routine.defaultProgressionStrategy ?? null,
                                exerciseStrategies: routine.exercises.map(
                                  (e) =>
                                    e.progressionStrategy ??
                                    routine.defaultProgressionStrategy ??
                                    null,
                                ),
                              },
                            };
                          }}
                        />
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
                {routine.notes && <p className="tita-routine-card__notes">{routine.notes}</p>}
                <ol>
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
                        onClick={() => void handleStartWorkout(routine)}
                        disabled={startingRoutineId === routine.id}
                        data-testid={`start-routine-btn-${routine.id}`}
                        leftIcon={<PlayIcon size={18} />}
                      >
                        {startingRoutineId === routine.id ? 'Abrindo...' : 'Começar'}
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => handleOpenEdit(routine)}
                        data-testid={`edit-routine-btn-${routine.id}`}
                      >
                        Editar
                      </Button>
                      <IntelligenceAction
                        key={routine.updatedAt}
                        label="Analisar rotina"
                        getSummary={async () =>
                          routineSummary(routine, await libraryService.getExercises())
                        }
                      />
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
        onClose={() => setIsTemplateBrowserOpen(false)}
        templateService={templateService}
        onTemplateCloned={() => {
          loadData();
          setActiveTab('active');
        }}
      />

      {/* Discovery Wizard Dialog */}
      <DiscoveryWizardDialog
        isOpen={isDiscoveryOpen}
        onClose={() => setIsDiscoveryOpen(false)}
        templateService={templateService}
        onProgramSelected={() => {
          loadData();
          setActiveTab('active');
        }}
      />
    </div>
  );
};
