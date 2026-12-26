import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation } from 'react-router-dom';
import {
  executeImport,
  preflightImport,
  type ImportPreflightResult,
} from '../../backup/backup-importer.js';
import { isProgramLink, readProgramLink } from '../../backup/program-link.js';
import {
  findImportedProgram,
  importShareableProgram,
  validateShareableProgram,
  type TitanProgramShareV1,
} from '../../backup/program-sharing.js';
import { builtinExerciseName } from '../../data/builtin-display.js';
import { sortRoutinesByWeekday, WEEKDAY_LABELS } from '../../domain/weekday.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { isTimedExercise } from '../../exercise-3d/media.js';
import { takeIncomingShare } from '../../platform/incoming-share.js';
import {
  hasNativeIncomingJson,
  isAndroidApk,
  onNativeIncomingJson,
  takeNativeIncomingJson,
} from '../../platform/native-incoming-json.js';
import { getAppDatabase } from '../../services/db-provider.js';
import { ExerciseLibraryService } from '../../services/exercise-library-service.js';
import { Button, Dialog, LoadingFallback, StatusBanner } from '../../ui/components/index.js';
import { useAccount } from '../account/use-account.js';
import { formatPlan } from '../../ui/set-format.js';
import { SetType } from '../../domain/enums/set-type.js';
import './import.css';

const MAX_FILE_BYTES = 5_000_000;

type Preview =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'program'; program: TitanProgramShareV1; repeated: boolean }
  | { kind: 'backup'; preflight: ImportPreflightResult };

interface ImportContextValue {
  /** Abre o seletor de arquivo do aparelho. */
  readonly pickFile: () => void;
  /** Muda a cada importação ou sincronização, para as telas lerem os dados de novo. */
  readonly version: number;
}

const ImportContext = createContext<ImportContextValue>({ pickFile: () => {}, version: 0 });
export const useImport = (): ImportContextValue => useContext(ImportContext);

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Não foi possível abrir este arquivo.';

async function readPreview(text: string): Promise<Preview> {
  const db = getAppDatabase();
  if (!db.isOpen()) await db.open();
  const { valid, shareable, errors } = validateShareableProgram(text);
  if (valid && shareable) {
    return {
      kind: 'program',
      program: shareable,
      repeated: (await findImportedProgram(db, shareable)) !== null,
    };
  }
  const preflight = await preflightImport(db, text);
  if (preflight.valid) return { kind: 'backup', preflight };
  const looksLikeProgram = text.includes('"titan-program"');
  return {
    kind: 'error',
    message: looksLikeProgram
      ? errors.join(' ')
      : 'Este arquivo não é um treino nem um backup do Titã. Nada foi alterado.',
  };
}

/** Tudo que entra no app passa por aqui: arquivo, link, compartilhamento do sistema e backup. */
export function ImportProvider({ children }: { children: React.ReactNode }) {
  const { hash, pathname } = useLocation();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [replace, setReplace] = useState(false);
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);

  const open = useCallback(async (read: () => Promise<string>) => {
    setNotice(null);
    setReplace(false);
    setPreview({ kind: 'loading' });
    try {
      setPreview(await readPreview(await read()));
    } catch (error) {
      setPreview({ kind: 'error', message: errorText(error) });
    }
  }, []);
  const openFile = useCallback(
    (file: File) =>
      open(async () => {
        if (!file.name.toLowerCase().endsWith('.json') || file.size > MAX_FILE_BYTES)
          throw new Error('Escolha um arquivo .json de até 5 MB.');
        return file.text();
      }),
    [open],
  );

  // O aviso vale para a tela em que apareceu.
  useEffect(() => setNotice(null), [pathname]);

  useEffect(() => {
    if (!isProgramLink(hash)) return;
    // Sai da barra de endereço na hora: recarregar ou voltar não abre de novo.
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search,
    );
    void open(() => readProgramLink(hash));
  }, [hash, open]);

  useEffect(() => {
    let live = true;
    let listener: { remove: () => Promise<void> } | null = null;
    const receive = async () => {
      const incoming = await takeNativeIncomingJson();
      if (!live || !incoming) return;
      await open(async () => {
        if (incoming.error || incoming.text === undefined)
          throw new Error(incoming.error ?? 'O arquivo chegou vazio.');
        return incoming.text;
      });
    };
    if (isAndroidApk()) {
      void onNativeIncomingJson(() => void receive()).then((handle) => {
        if (live) listener = handle;
        else void handle?.remove();
      });
      // Com o app fechado, o arquivo chega antes de a tela começar a escutar.
      void hasNativeIncomingJson().then((present) => (present ? receive() : undefined));
    }
    if (new URLSearchParams(window.location.search).has('shareError'))
      setPreview({ kind: 'error', message: 'O arquivo chegou inválido ou maior que 5 MB.' });
    void takeIncomingShare()
      .then((incoming) => {
        if (live && incoming) void open(async () => incoming.text);
      })
      .catch(() => {});
    const { launchQueue } = window as Window & {
      launchQueue?: {
        setConsumer: (
          consumer: (params: { files: Array<{ getFile: () => Promise<File> }> }) => void,
        ) => void;
      };
    };
    launchQueue?.setConsumer((params) => {
      void params.files[0]?.getFile().then((file) => (live ? openFile(file) : undefined));
    });
    return () => {
      live = false;
      void listener?.remove();
    };
  }, [open, openFile]);

  const confirm = async () => {
    if (preview?.kind !== 'program' && preview?.kind !== 'backup') return;
    setSaving(true);
    try {
      const db = getAppDatabase();
      await new ExerciseLibraryService(db).initialize();
      if (preview.kind === 'program') {
        const single = preview.program.kind === 'routine';
        const { routineIds } = await importShareableProgram(db, preview.program, {
          activate: !single,
        });
        setNotice(
          routineIds.length === 1
            ? 'Rotina guardada.'
            : `Treino guardado: ${routineIds.length} rotinas.`,
        );
      } else {
        const result = await executeImport(db, preview.preflight.backup!, {
          mode: replace ? 'replace_selected' : 'merge_keep_existing',
        });
        if (!result.success) throw new Error(result.error ?? 'O backup não foi importado.');
        setNotice(
          replace
            ? 'Backup restaurado. Uma cópia do que havia antes ficou guardada no aparelho.'
            : 'Backup importado. O que já estava no aparelho continua igual.',
        );
      }
      setPreview(null);
      setVersion((current) => current + 1);
    } catch (error) {
      setPreview({ kind: 'error', message: `${errorText(error)} Nada foi alterado.` });
    } finally {
      setSaving(false);
    }
  };

  // O que chega de outro aparelho pela conta também pede para reler a tela.
  const { versaoDados } = useAccount();
  const value = useMemo(
    () => ({ pickFile: () => input.current?.click(), version: version + versaoDados }),
    [version, versaoDados],
  );
  const ready = preview?.kind === 'program' || preview?.kind === 'backup';
  return (
    <ImportContext.Provider value={value}>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="import-file-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void openFile(file);
        }}
      />
      {notice && (
        <div className="tita-import-notice">
          <StatusBanner
            type="success"
            message={notice}
            onDismiss={() => setNotice(null)}
            testId="import-notice"
          />
        </div>
      )}
      {children}
      <Dialog
        isOpen={preview !== null}
        onClose={() => !saving && setPreview(null)}
        title={
          preview?.kind === 'program'
            ? preview.program.program.name
            : preview?.kind === 'backup'
              ? 'Backup do Titã'
              : 'Trazer treino'
        }
        className="tita-import"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPreview(null)} disabled={saving}>
              {ready ? 'Agora não' : 'Fechar'}
            </Button>
            {ready && (
              <Button
                onClick={() => void confirm()}
                isLoading={saving}
                variant={replace ? 'danger' : 'primary'}
                data-testid="confirm-json-import"
              >
                {preview.kind === 'backup'
                  ? replace
                    ? 'Substituir pelos dados do backup'
                    : 'Importar backup'
                  : preview.repeated
                    ? 'Trazer outra cópia'
                    : preview.program.kind === 'routine'
                      ? 'Guardar rotina'
                      : 'Usar este treino'}
              </Button>
            )}
          </>
        }
      >
        {preview?.kind === 'loading' && <LoadingFallback message="Abrindo o treino..." />}
        {preview?.kind === 'error' && <p role="alert">{preview.message}</p>}
        {preview?.kind === 'program' && (
          <ProgramPreview program={preview.program} repeated={preview.repeated} />
        )}
        {preview?.kind === 'backup' && (
          <BackupPreview preflight={preview.preflight} replace={replace} onReplace={setReplace} />
        )}
      </Dialog>
    </ImportContext.Provider>
  );
}

function ProgramPreview({
  program,
  repeated,
}: {
  program: TitanProgramShareV1;
  repeated: boolean;
}) {
  const custom = new Map(program.customExercises?.map(({ id, name }) => [id, name]));
  const routines = sortRoutinesByWeekday(
    program.routines.map((routine) => ({ ...routine, id: routine.localRefId })),
  );
  return (
    <div className="tita-import__program" data-testid="program-preview">
      {repeated ? (
        <p role="status" data-testid="program-repeated">
          <strong>Este treino já está no app.</strong> Trazer de novo cria outra cópia das rotinas.
        </p>
      ) : (
        <p>
          {program.kind === 'routine'
            ? 'A rotina entra na sua lista.'
            : 'Vira o seu treino da semana. As rotinas que você já tem continuam guardadas.'}
        </p>
      )}
      {routines.map((routine, index) => (
        <details key={routine.localRefId} open={routines.length === 1}>
          <summary>
            <span>
              <strong>{routine.weekday ? WEEKDAY_LABELS[routine.weekday] : `${index + 1}`}</strong>
              {routine.name}
            </span>
            <span className="tita-muted">
              {routine.exercises.length}{' '}
              {routine.exercises.length === 1 ? 'exercício' : 'exercícios'}
            </span>
          </summary>
          <ul>
            {routine.exercises.map((slot, position) => (
              <li key={position}>
                <ExerciseThumb exerciseId={slot.exerciseId} />
                <span>
                  <strong>
                    {builtinExerciseName(
                      slot.exerciseId,
                      custom.get(slot.exerciseId) ?? slot.exerciseName ?? 'Exercício',
                    )}
                  </strong>
                  <span>
                    {formatPlan(
                      slot.sets.map((set) => ({ ...set, type: set.type ?? SetType.NORMAL })),
                      isTimedExercise(slot.exerciseId),
                    )}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}

function BackupPreview({
  preflight,
  replace,
  onReplace,
}: {
  preflight: ImportPreflightResult;
  replace: boolean;
  onReplace: (replace: boolean) => void;
}) {
  const { counts, dateRange } = preflight;
  const day = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
  return (
    <div className="tita-import__program" data-testid="backup-preview">
      <dl className="tita-facts">
        {(
          [
            ['Treinos feitos', 'workoutSnapshots'],
            ['Rotinas', 'routines'],
            ['Exercícios', 'exercises'],
            ['Medidas', 'measurements'],
          ] as const
        ).map(([label, store]) => (
          <div key={store}>
            <dt>{label}</dt>
            <dd>{counts[store] ?? 0}</dd>
          </div>
        ))}
      </dl>
      {dateRange && (
        <p>
          Treinos de {day(dateRange.earliest)} a {day(dateRange.latest)}.
        </p>
      )}
      <p>
        {replace
          ? 'O que está no aparelho dá lugar ao backup. Antes disso, uma cópia fica guardada aqui.'
          : 'Só entra o que falta. Nada do que já está no aparelho é trocado.'}
      </p>
      <label className="tita-check">
        <input
          type="checkbox"
          checked={replace}
          onChange={(event) => onReplace(event.target.checked)}
        />
        Substituir o que está no aparelho
      </label>
    </div>
  );
}
