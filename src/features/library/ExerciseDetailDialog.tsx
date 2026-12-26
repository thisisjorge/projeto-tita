import React, { Suspense, lazy, useState, useEffect, useMemo } from 'react';
import type { Exercise } from '../../domain/entities/exercise.js';
import {
  ExerciseLibraryService,
  type ExerciseHistorySummary,
} from '../../services/exercise-library-service.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { isTimedExercise, motionOf } from '../../exercise-3d/media.js';
import { Dialog, Button, LoadingFallback } from '../../ui/components/index.js';
import { StarIcon } from '../../ui/components/icons.js';
import { HelpAction } from '../intelligence/HelpAction.js';
import { libraryHelpContext } from '../../intelligence/help.js';
import './library.css';

const Exercise3D = lazy(() => import('../../exercise-3d/Exercise3D.js'));

interface ExerciseDetailDialogProps {
  exercise: Exercise | null;
  isOpen: boolean;
  onClose: () => void;
  service?: ExerciseLibraryService;
  onSelectExercise?: (exercise: Exercise) => void;
  onExerciseUpdated?: () => void;
  onEdit?: (exercise: Exercise) => void;
}

const kg = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg`;

export const ExerciseDetailDialog: React.FC<ExerciseDetailDialogProps> = ({
  exercise,
  isOpen,
  onClose,
  service,
  onSelectExercise,
  onExerciseUpdated,
  onEdit,
}) => {
  const resolvedService = useMemo(() => service ?? new ExerciseLibraryService(), [service]);
  const [current, setCurrent] = useState<Exercise | null>(exercise);
  const [history, setHistory] = useState<ExerciseHistorySummary | null>(null);
  const [alternatives, setAlternatives] = useState<Exercise[]>([]);
  const [isFav, setIsFav] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (exercise) setCurrent(exercise);
  }, [exercise]);

  useEffect(() => {
    if (!current || !isOpen) return;
    let live = true;
    setHistory(null);
    setConfirmingDelete(false);
    setError('');
    void Promise.all([
      resolvedService.isFavorite(current.id),
      resolvedService.getExerciseHistory(current.id),
      resolvedService.getAlternatives(current),
    ])
      .then(([favorite, past, similar]) => {
        if (!live) return;
        setIsFav(favorite);
        setHistory(past);
        setAlternatives(similar);
      })
      .catch(() => {});
    document.querySelector('.tita-exercise-sheet .tita-dialog')?.scrollTo({ top: 0 });
    return () => {
      live = false;
    };
  }, [current, isOpen, resolvedService]);

  if (!current) return null;

  const toggleFavorite = async () => {
    setIsFav(await resolvedService.toggleFavorite(current.id));
    onExerciseUpdated?.();
  };
  const remove = async () => {
    try {
      await resolvedService.deleteCustomExercise(current.id);
      onExerciseUpdated?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível excluir.');
    }
  };
  const custom = current.source === 'custom';
  const secondary = current.secondaryMuscles.length
    ? ` Também trabalha ${current.secondaryMuscles.join(', ').toLocaleLowerCase('pt-BR')}.`
    : '';

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title={current.name}
      description={`${current.primaryMuscle}, ${current.equipment.toLocaleLowerCase('pt-BR')}`}
      className="tita-exercise-sheet"
      footer={
        <>
          {custom && onEdit && (
            <Button variant="secondary" onClick={() => onEdit(current)}>
              Editar
            </Button>
          )}
          {custom && (
            <Button
              variant="danger"
              onClick={() => (confirmingDelete ? void remove() : setConfirmingDelete(true))}
            >
              {confirmingDelete ? 'Confirmar exclusão' : 'Excluir'}
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={() => void toggleFavorite()}
            aria-pressed={isFav}
            data-testid="detail-favorite-btn"
            leftIcon={<StarIcon size={18} filled={isFav} />}
          >
            {isFav ? 'Nos favoritos' : 'Favoritar'}
          </Button>
          {onSelectExercise ? (
            <Button
              onClick={() => {
                onSelectExercise(current);
                onClose();
              }}
            >
              Adicionar ao treino
            </Button>
          ) : (
            <Button onClick={onClose}>Fechar</Button>
          )}
        </>
      }
    >
      <div className="tita-exercise-sheet__body">
        <div className="tita-exercise-sheet__model">
          {motionOf(current.id) ? (
            <Suspense fallback={<ExerciseThumb exerciseId={current.id} eager />}>
              <Exercise3D key={current.id} exerciseId={current.id} name={current.name} details />
            </Suspense>
          ) : (
            <p className="tita-exercise-sheet__none">
              Este exercício não tem modelo 3D.{secondary}
            </p>
          )}
        </div>

        <div className="tita-exercise-sheet__info">
          {error && <p role="alert">{error}</p>}
          {current.instructions.length > 0 && (
            <section>
              <h3>Como fazer</h3>
              <ol>
                {current.instructions.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
          )}
          <section>
            <h3>Seu histórico</h3>
            {!history ? (
              <LoadingFallback message="Somando..." />
            ) : history.totalSessions === 0 ? (
              <p>Você ainda não treinou este exercício.</p>
            ) : (
              <>
                {!isTimedExercise(current.id) && history.bestWeight !== null && (
                  <dl className="tita-facts">
                    <div>
                      <dt>Maior carga</dt>
                      <dd>{kg(history.bestWeight)}</dd>
                    </div>
                    {history.bestEstimated1RM !== null && (
                      <div>
                        <dt>1RM estimado</dt>
                        <dd>{kg(history.bestEstimated1RM)}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Treinos</dt>
                      <dd>{history.totalSessions}</dd>
                    </div>
                  </dl>
                )}
                <ul className="tita-exercise-sheet__sessions">
                  {history.recentSessions.map((session) => (
                    <li key={session.workoutId}>
                      <span>
                        {new Date(session.date).toLocaleDateString('pt-BR', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </span>
                      <span>
                        {session.completedSets
                          .map((set) =>
                            set.weight
                              ? `${set.weight.toLocaleString('pt-BR')} kg × ${set.reps}`
                              : `${set.reps} reps`,
                          )
                          .join(', ')}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          {alternatives.length > 0 && (
            <section>
              <h3>Parecidos</h3>
              <ul className="tita-exercise-sheet__similar">
                {alternatives.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => setCurrent(item)}>
                      <ExerciseThumb exerciseId={item.id} />
                      <span>{item.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <HelpAction
            key={current.id}
            screen="library"
            exercise={current}
            embedded
            getContext={() => libraryHelpContext(current)}
          />
        </div>
      </div>
    </Dialog>
  );
};
