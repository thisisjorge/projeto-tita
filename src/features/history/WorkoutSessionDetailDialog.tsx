import React, { useState } from 'react';
import { exportWorkoutSnapshot } from '../../backup/backup-exporter.js';
import { builtinExerciseName } from '../../data/builtin-display.js';
import type { WorkoutSnapshot } from '../../domain/entities/workout-snapshot.js';
import { SetType } from '../../domain/enums/set-type.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { saveOrShareFile } from '../../platform/save-file.js';
import { Button, Dialog, StatusBanner, UploadIcon } from '../../ui/components/index.js';
import { formatDuration, formatSet } from '../../ui/set-format.js';
import { ShareWorkoutDialog } from '../share/ShareWorkoutDialog.js';
import { WorkoutNameField } from '../share/WorkoutNameField.js';
import './history.css';

export interface WorkoutSessionDetailDialogProps {
  readonly snapshot: WorkoutSnapshot | null;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onRenamed: (snapshot: WorkoutSnapshot) => void;
  readonly onDelete?: (snapshotId: string) => Promise<void>;
}

export const WorkoutSessionDetailDialog: React.FC<WorkoutSessionDetailDialogProps> = ({
  snapshot,
  isOpen,
  onClose,
  onRenamed,
  onDelete,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!snapshot || !isOpen) return null;
  if (sharing)
    return (
      <ShareWorkoutDialog
        snapshot={snapshot}
        onClose={() => setSharing(false)}
        onRenamed={onRenamed}
      />
    );

  const run = async (action: () => Promise<void>, message: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch {
      setError(message);
    } finally {
      setBusy(false);
    }
  };
  const minutes = Math.round(snapshot.activeDurationMs / 60_000);

  return (
    <Dialog
      isOpen={isOpen}
      onClose={() => {
        setConfirmDelete(false);
        setRenaming(false);
        onClose();
      }}
      title={snapshot.title}
      description={new Date(snapshot.startedAt).toLocaleString('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })}
      footer={
        confirmDelete ? (
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Manter
            </Button>
            <Button
              variant="danger"
              isLoading={busy}
              onClick={() =>
                void run(async () => {
                  await onDelete!(snapshot.id);
                  setConfirmDelete(false);
                  onClose();
                }, 'O treino não foi apagado.')
              }
              data-testid="confirm-delete-snapshot-btn"
            >
              Apagar de vez
            </Button>
          </>
        ) : (
          <>
            {onDelete && (
              <Button
                variant="ghost"
                onClick={() => setConfirmDelete(true)}
                data-testid="delete-snapshot-btn"
              >
                Apagar treino
              </Button>
            )}
            <Button
              variant="secondary"
              disabled={busy}
              data-testid="export-snapshot-btn"
              onClick={() =>
                void run(async () => {
                  const { json } = await exportWorkoutSnapshot(snapshot);
                  await saveOrShareFile(
                    `tita-treino-${snapshot.startedAt.slice(0, 10)}.json`,
                    json,
                    snapshot.title,
                  );
                }, 'O arquivo não foi salvo.')
              }
            >
              Salvar em arquivo
            </Button>
            <Button
              leftIcon={<UploadIcon size={18} />}
              style={{ flexGrow: 1 }}
              onClick={() => setSharing(true)}
              data-testid="share-snapshot-btn"
            >
              Compartilhar
            </Button>
          </>
        )
      }
    >
      <div className="tita-session" data-testid="session-detail">
        {error && <StatusBanner type="error" message={error} />}
        {confirmDelete && (
          <p role="alert">Este treino sai do histórico e das suas cargas. Não dá para desfazer.</p>
        )}
        {renaming ? (
          <WorkoutNameField snapshot={snapshot} onRenamed={onRenamed} autoFocus />
        ) : (
          <Button
            variant="ghost"
            style={{ justifySelf: 'start' }}
            onClick={() => setRenaming(true)}
            data-testid="rename-snapshot-btn"
          >
            Trocar nome
          </Button>
        )}
        <dl className="tita-facts">
          <div>
            <dt>Duração</dt>
            <dd>{minutes ? formatDuration(minutes * 60) : 'menos de 1 min'}</dd>
          </div>
          <div>
            <dt>Séries</dt>
            <dd>{snapshot.completedSetsCount}</dd>
          </div>
          <div>
            <dt>Carga somada</dt>
            <dd>{snapshot.totalVolumeKg.toLocaleString('pt-BR')} kg</dd>
          </div>
        </dl>
        {snapshot.notes && <p>{snapshot.notes}</p>}
        <ul>
          {snapshot.exercises.map((exercise, index) => {
            const done = exercise.sets.filter((set) => set.completed);
            return (
              <li key={index}>
                <ExerciseThumb exerciseId={exercise.exerciseId} />
                <div>
                  <h3>{builtinExerciseName(exercise.exerciseId, exercise.exerciseName)}</h3>
                  {done.length === 0 && <p>Não foi feito.</p>}
                  <ol>
                    {done.map((set) => (
                      <li key={set.id}>
                        {formatSet(exercise.exerciseId, set)}
                        {set.type === SetType.WARMUP && ' (aquecimento)'}
                        {set.rir !== undefined && `, ${set.rir} na reserva`}
                        {set.rpe !== undefined && `, esforço ${set.rpe}`}
                        {set.notes && <span>{set.notes}</span>}
                      </li>
                    ))}
                  </ol>
                </div>
              </li>
            );
          })}
        </ul>
        {snapshot.substitutions?.length ? (
          <p className="tita-muted">
            Trocas:{' '}
            {snapshot.substitutions

              .map(
                (item) =>
                  `${builtinExerciseName(item.fromExerciseId, 'um exercício')} por ${builtinExerciseName(item.toExerciseId, 'outro')}`,
              )
              .join('; ')}
            .
          </p>
        ) : null}
      </div>
    </Dialog>
  );
};
