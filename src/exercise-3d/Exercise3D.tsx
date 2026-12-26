import React, { useEffect, useRef, useState } from 'react';
import { CheckIcon, CrossIcon, PauseIcon, PlayIcon } from '../ui/components/icons.js';
import { BodyToggle } from './BodyToggle.js';
import { motionDetails, type CommonMistake } from './details.js';
import { ExerciseThumb, useBody } from './ExerciseThumb.js';
import { mistakeText } from './mistakes.js';
import { MEDIA_BASE, motionOf, shownVariation } from './media.js';
import { fetch3D } from './store.js';
import type { ExercisePlayer, Library } from './player/index.js';

let library: Library | null = null;

/** O número do pacote é relativo ao músculo mais usado, não uma porcentagem do esforço. */
const MAIN_SHARE = 70;

type Status = 'loading' | 'ready' | 'offline' | 'error' | 'unsupported';

const MESSAGES: Partial<Record<Status, string>> = {
  offline: 'Sem internet. O 3D deste exercício carrega quando a conexão voltar.',
  error: 'O 3D não carregou.',
  unsupported: 'Este aparelho não abre o 3D. A imagem mostra a posição do exercício.',
};

function hasWebGL(): boolean {
  try {
    const probe = document.createElement('canvas').getContext('webgl2');
    probe?.getExtension('WEBGL_lose_context')?.loseContext();
    return probe !== null;
  } catch {
    return false;
  }
}

/**
 * O exercício em 3D: gira com o dedo, pausa e muda a velocidade.
 * `details` acrescenta os músculos e os erros comuns, que mudam o próprio modelo.
 */
export function Exercise3D({
  exerciseId,
  name,
  details = false,
  stageOnly = false,
  poster,
}: {
  exerciseId: string;
  name: string;
  details?: boolean;
  /** Só o modelo, sem botões nem avisos. */
  stageOnly?: boolean;
  /** Imagem parada no lugar da miniatura. */
  poster?: string;
}) {
  const body = useBody();
  const motion = motionOf(exerciseId);
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<ExercisePlayer | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);
  const [playing, setPlaying] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [slow, setSlow] = useState(false);
  const [muscle, setMuscle] = useState(0);
  const [mistake, setMistake] = useState<CommonMistake | null>(null);
  const [wrong, setWrong] = useState(true);
  const info = motion ? motionDetails(motion) : null;

  // Cada exercício e corpo ganha o próprio palco. Sair da tela libera a memória de vídeo.
  useEffect(() => {
    if (!motion || !host.current) return;
    let gone = false;
    let live: ExercisePlayer | null = null;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.current.append(canvas);
    setStatus('loading');
    setMuscle(0);
    setMistake(null);
    void (async () => {
      if (!hasWebGL()) {
        setStatus('unsupported');
        return;
      }
      try {
        const module = await import('./player/index.js');
        if (gone) return;
        library ??= new module.Library(MEDIA_BASE, fetch3D);
        live = new module.ExercisePlayer(canvas, { library, zoom: false });
        const shares = motionDetails(motion).muscles.map((item) => item.share / 100);
        const open = () => live!.load(motion, body, shares);
        // Uma falha passageira da rede ganha uma segunda chance antes de sobrar só a imagem.
        const loaded = await open().catch(async () => {
          await new Promise((resolve) => setTimeout(resolve, 800));
          return !gone && open();
        });
        if (!loaded || gone) return;
        player.current = live;
        setStatus('ready');
      } catch {
        if (!gone) setStatus(navigator.onLine ? 'error' : 'offline');
      }
    })();
    return () => {
      gone = true;
      player.current = null;
      live?.dispose();
      canvas.remove();
    };
  }, [motion, body, attempt]);

  useEffect(() => {
    if (status !== 'offline' && status !== 'error') return;
    const retry = () => setAttempt((count) => count + 1);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [status]);

  useEffect(() => {
    if (status !== 'ready' || !player.current) return;
    player.current.speed = slow ? 0.4 : 1;
    if (playing) player.current.play();
    else player.current.pause();
  }, [status, playing, slow]);

  if (!motion || !info) return null;

  const variation = shownVariation(exerciseId);
  const show = (next: CommonMistake | null, asWrong = true) => {
    setMistake(next);
    setWrong(asWrong);
    setMuscle(0);
    player.current?.select(0);
    player.current?.compare(next, asWrong);
  };
  const highlight = (index: number) => {
    if (mistake) show(null);
    setMuscle(index);
    player.current?.select(index);
  };
  const ready = status === 'ready';

  const stage = (
    <div
      className="tita-3d__stage"
      data-testid="exercise-3d"
      data-status={status}
      data-motion={motion}
    >
      {poster ? (
        <img className="tita-thumb" src={poster} alt="" />
      ) : (
        <ExerciseThumb exerciseId={exerciseId} eager />
      )}
      <div
        ref={host}
        className="tita-3d__live"
        role="img"
        aria-label={`${name}: modelo 3D em movimento. Arraste para girar.`}
      />
      {status === 'loading' && !stageOnly && (
        <span className="tita-3d__loading">Carregando 3D</span>
      )}
      {mistake && (
        <div className="tita-3d__compare" role="group" aria-label={`Comparar: ${mistake.label}`}>
          <button
            type="button"
            className="tita-3d__wrong"
            aria-pressed={wrong}
            onClick={() => show(mistake, true)}
          >
            <CrossIcon size={18} />
            Errado
          </button>
          <button
            type="button"
            className="tita-3d__right"
            aria-pressed={!wrong}
            onClick={() => show(mistake, false)}
          >
            <CheckIcon size={18} />
            Certo
          </button>
        </div>
      )}
    </div>
  );
  if (stageOnly) return stage;

  return (
    <div className="tita-3d" data-details={details || undefined}>
      {stage}
      <div className="tita-3d__controls">
        {ready && (
          <>
            <button
              type="button"
              className="tita-3d__play"
              aria-label={playing ? 'Pausar movimento' : 'Continuar movimento'}
              onClick={() => setPlaying(!playing)}
            >
              {playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
            </button>
            <button
              type="button"
              className="tita-chip"
              aria-pressed={slow}
              onClick={() => setSlow(!slow)}
            >
              Câmera lenta
            </button>
          </>
        )}
        <BodyToggle />
      </div>
      {MESSAGES[status] && (
        <p className="tita-3d__note" role="status">
          {MESSAGES[status]}{' '}
          {status === 'error' && (
            <button
              type="button"
              className="tita-link"
              onClick={() => setAttempt((count) => count + 1)}
            >
              Tentar de novo
            </button>
          )}
        </p>
      )}
      {variation && (
        <p className="tita-3d__note">
          O modelo mostra uma variação próxima: {variation.toLocaleLowerCase('pt-BR')}.
        </p>
      )}
      {details && info.muscles.length > 0 && (
        <section className="tita-3d__section" aria-label="Músculos trabalhados">
          <h3>Músculos trabalhados</h3>
          <div className="tita-3d__muscles">
            {info.muscles.map((item, index) =>
              item.share > 0 ? (
                <button
                  key={item.name}
                  type="button"
                  disabled={!ready}
                  aria-pressed={muscle === index + 1}
                  onClick={() => highlight(muscle === index + 1 ? 0 : index + 1)}
                >
                  <span>{item.name}</span>
                  <span className="tita-3d__bar" aria-hidden="true">
                    <i style={{ width: `${Math.max(4, item.share)}%` }} />
                  </span>
                  <span>{item.share >= MAIN_SHARE ? 'Principal' : 'Ajuda'}</span>
                </button>
              ) : null,
            )}
          </div>
        </section>
      )}
      {details && info.mistakes.length > 0 && (
        <section className="tita-3d__section" aria-label="Erros comuns">
          <h3>Erros comuns</h3>
          {ready && <p className="tita-3d__note">Toque em um erro para ver no modelo.</p>}
          <div className="tita-3d__mistakes">
            {info.mistakes.map((item) => {
              const text = mistakeText(motion, item);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!ready}
                  aria-pressed={mistake?.id === item.id}
                  onClick={(event) => {
                    show(mistake?.id === item.id ? null : item);
                    // Sai de trás do modelo, que fica preso no topo.
                    event.currentTarget.scrollIntoView({ block: 'nearest' });
                  }}
                >
                  <strong>{item.label}</strong>
                  {text.fix ? (
                    <>
                      <span className="tita-3d__wrong">
                        <CrossIcon size={16} />
                        {text.wrong}
                      </span>
                      <span className="tita-3d__right">
                        <CheckIcon size={16} />
                        {text.fix}
                      </span>
                    </>
                  ) : (
                    text.wrong
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

export default Exercise3D;
