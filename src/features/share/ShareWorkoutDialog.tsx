import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { WorkoutSnapshot } from '../../domain/entities/workout-snapshot.js';
import { weightComparisons } from '../../domain/year/index.js';
import { BodyToggle } from '../../exercise-3d/BodyToggle.js';
import { useBody } from '../../exercise-3d/ExerciseThumb.js';
import { motionOf } from '../../exercise-3d/media.js';
import { fileShareAdapter } from '../../platform/file-share-adapter.js';
import { isNativePlatform } from '../../platform/platform-detector.js';
import { toPng } from '../../ui/canvas.js';
import { Button, Dialog, DownloadIcon, UploadIcon } from '../../ui/components/index.js';
import { figurePhoto, figureThumb, type Figure } from './figure.js';
import { COLORS, MODELS, renderWorkoutCard, type ColorId, type ModelId } from './workout-card.js';
import { useRoast } from './roast.js';
import { workoutFacts, type WorkoutFacts } from './workout-facts.js';
import { WorkoutNameField } from './WorkoutNameField.js';
import './share.css';

interface Card {
  /** O que estava desenhado, para não enviar um cartão com o nome antigo. */
  readonly facts: WorkoutFacts;
  readonly blob: Blob;
  readonly url: string;
}

const HAS_COLORS: readonly ModelId[] = ['simples', 'boneco', 'ficha', 'peso', 'zoeira'];

export const ShareWorkoutDialog: React.FC<{
  readonly snapshot: WorkoutSnapshot;
  readonly onClose: () => void;
  readonly onRenamed: (snapshot: WorkoutSnapshot) => void;
}> = ({ snapshot, onClose, onRenamed }) => {
  const body = useBody();
  const strip = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [model, setModel] = useState<ModelId>('simples');
  const [color, setColor] = useState<ColorId>('escuro');
  const [showLoads, setShowLoads] = useState(true);
  const facts = useMemo(() => workoutFacts(snapshot, showLoads), [snapshot, showLoads]);
  const posed = useMemo(() => facts.lines.filter((line) => motionOf(line.exerciseId)), [facts]);
  const [exerciseId, setExerciseId] = useState(posed[0]?.exerciseId ?? '');
  const [figure, setFigure] = useState<Figure | null>(null);
  const [thumbs, setThumbs] = useState<ReadonlyMap<string, Figure>>(new Map());
  const [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [photoAt, setPhotoAt] = useState(0.5);
  const [cards, setCards] = useState<Partial<Record<ModelId, Card>>>({});
  const [message, setMessage] = useState('');
  const roast = useRoast(snapshot);

  const comparison = weightComparisons(facts.volumeKg)[0] ?? null;
  const models = MODELS.filter(
    ({ id }) =>
      (id !== 'boneco' || posed.length > 0) &&
      (id !== 'ficha' || facts.lines.length > 0) &&
      (id !== 'peso' || facts.volumeKg > 0) &&
      (id !== 'zoeira' || (roast.enabled && facts.lines.length > 0)),
  );
  const chosen = models.some(({ id }) => id === model) ? model : 'simples';

  useEffect(() => {
    let gone = false;
    const wanted = [...new Set(facts.lines.map((line) => line.exerciseId))];
    void Promise.all(
      wanted.map(async (id) => {
        const motion = motionOf(id);
        const image = motion ? await figureThumb(motion, body).catch(() => null) : null;
        return image ? ([[id, image]] as const) : [];
      }),
    ).then((list) => !gone && setThumbs(new Map(list.flat())));
    return () => {
      gone = true;
    };
  }, [facts, body]);

  // O modelo grande só é baixado quando a pessoa chega no cartão do boneco.
  const wantsFigure = chosen === 'boneco';
  useEffect(() => {
    const motion = motionOf(exerciseId);
    if (!motion) return;
    let gone = false;
    let sharp = false;
    figureThumb(motion, body)
      .then((image) => !gone && !sharp && setFigure(image))
      .catch(() => {});
    if (wantsFigure)
      figurePhoto(motion, body)
        .then((image) => {
          sharp = true;
          if (!gone) setFigure(image);
        })
        .catch(() => {});
    return () => {
      gone = true;
    };
  }, [exerciseId, body, wantsFigure]);

  const figureName = posed.find((line) => line.exerciseId === exerciseId)?.name;
  const urls = useRef(new Set<string>());
  /** Desenha os cartões pedidos, um de cada vez. Devolve como parar no meio. */
  const paint = (ids: readonly ModelId[]) => {
    let gone = false;
    void (async () => {
      for (const id of ids) {
        const canvas = await renderWorkoutCard(id, {
          facts,
          color,
          figure,
          figureName,
          thumbs,
          comparison,
          photo,
          photoAt,
          roast: roast.text,
        });
        if (gone) return;
        const blob = await toPng(canvas);
        if (gone) return;
        const url = URL.createObjectURL(blob);
        urls.current.add(url);
        setCards((before) => {
          const old = before[id]?.url;
          if (old) {
            urls.current.delete(old);
            // A imagem antiga ainda está na tela até a nova carregar.
            setTimeout(() => URL.revokeObjectURL(old), 1000);
          }
          return { ...before, [id]: { blob, url, facts } };
        });
      }
    })().catch(() => !gone && setMessage('Não deu para montar a imagem.'));
    return () => {
      gone = true;
    };
  };
  // O cartão que está na tela é desenhado primeiro.
  useEffect(
    () =>
      paint(
        MODELS.map(({ id }) => id)
          .filter((id) => id !== 'foto' && id !== 'zoeira')
          .sort((a, b) => Number(b === chosen) - Number(a === chosen)),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- trocar de modelo não muda os desenhos
    [facts, color, figure, figureName, thumbs],
  );
  useEffect(
    () => paint(['foto']),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só o que aparece no cartão de foto
    [facts, photo, photoAt],
  );
  useEffect(
    () => (roast.text ? paint(['zoeira']) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só o que aparece no cartão da zoeira
    [facts, color, roast.text],
  );
  useEffect(() => {
    const made = urls.current;
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const go = (id: ModelId) => {
    setModel(id);
    setMessage('');
    const area = strip.current;
    const item = area?.querySelector<HTMLElement>(`[data-model="${id}"]`);
    if (area && item)
      area.scrollTo({
        left: item.offsetLeft - (area.clientWidth - item.offsetWidth) / 2,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
  };
  const settle = () => {
    const area = strip.current;
    if (!area) return;
    const middle = area.scrollLeft + area.clientWidth / 2;
    let nearest: ModelId = chosen;
    let distance = Infinity;
    area.querySelectorAll<HTMLElement>('[data-model]').forEach((item) => {
      const away = Math.abs(item.offsetLeft + item.offsetWidth / 2 - middle);
      if (away < distance) {
        distance = away;
        nearest = item.dataset.model as ModelId;
      }
    });
    if (nearest !== chosen) {
      setModel(nearest);
      setMessage('');
    }
  };

  const pick = async (chosenFile: File | undefined) => {
    if (!chosenFile) return;
    try {
      setPhoto(await createImageBitmap(chosenFile));
      setPhotoAt(0.5);
      setMessage('');
    } catch {
      setMessage('Não deu para abrir essa foto. Tente uma em JPG ou PNG.');
    }
  };

  const card = cards[chosen];
  const fileName = `tita-${snapshot.startedAt.slice(0, 10)}-${chosen}.png`;
  const canShare = isNativePlatform() || fileShareAdapter.canShareImage();
  const waiting = card?.facts !== facts || (chosen === 'foto' && !photo);

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title="Compartilhar treino"
      className="tita-share"
      footer={
        <div className="tita-share__actions">
          {canShare && (
            <Button
              size="lg"
              leftIcon={<UploadIcon size={20} />}
              disabled={waiting}
              data-testid="share-workout-image"
              onClick={async () => {
                const outcome = await fileShareAdapter.shareImage(card!.blob, fileName);
                setMessage(
                  outcome === 'unavailable' ? 'Não deu para abrir o compartilhamento.' : '',
                );
              }}
            >
              Enviar
            </Button>
          )}
          {!isNativePlatform() && (
            <Button
              size="lg"
              variant={canShare ? 'secondary' : 'primary'}
              leftIcon={<DownloadIcon size={20} />}
              disabled={waiting}
              onClick={() => {
                fileShareAdapter.saveImage(card!.blob, fileName);
                setMessage('Imagem salva nos downloads.');
              }}
            >
              Salvar
            </Button>
          )}
          {fileShareAdapter.canCopyImage() && (
            <Button
              size="lg"
              variant="secondary"
              className="tita-share__copy"
              disabled={waiting}
              onClick={async () =>
                setMessage(
                  (await fileShareAdapter.copyImage(card!.blob))
                    ? 'Imagem copiada. É só colar na conversa.'
                    : 'Não deu para copiar. Use Salvar.',
                )
              }
            >
              Copiar
            </Button>
          )}
        </div>
      }
    >
      <div
        className="tita-share__strip"
        ref={strip}
        onScroll={settle}
        tabIndex={0}
        role="group"
        aria-label="Modelos de cartão"
      >
        {models.map(({ id, name }) => (
          <div key={id} data-model={id} className={`tita-share__card tita-share__card--${id}`}>
            {cards[id] ? (
              <img
                src={cards[id].url}
                width={1080}
                height={1080}
                alt={`Cartão ${name}: ${facts.title}, ${facts.date}`}
                aria-hidden={id !== chosen}
              />
            ) : (
              <span className="tita-share__wait" />
            )}
            {id === 'foto' && !photo && (
              <Button onClick={() => file.current?.click()} data-testid="pick-photo">
                Escolher foto
              </Button>
            )}
            {id === 'zoeira' && !roast.text && (
              <Button isLoading={roast.busy} onClick={() => void roast.ask()}>
                Zoar meu treino
              </Button>
            )}
          </div>
        ))}
      </div>
      <div className="tita-share__models" role="group" aria-label="Modelo">
        {models.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={id === chosen} onClick={() => go(id)}>
            {name}
          </button>
        ))}
      </div>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        data-testid="photo-input"
        onChange={(event) => {
          void pick(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <WorkoutNameField snapshot={snapshot} onRenamed={onRenamed} />
      <div className="tita-share__options">
        {HAS_COLORS.includes(chosen) && (
          <div className="tita-segmented" role="group" aria-label="Cor do cartão">
            {COLORS.map(({ id, name }) => (
              <button
                key={id}
                type="button"
                aria-pressed={id === color}
                onClick={() => setColor(id)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {chosen === 'boneco' && (
          <div className="tita-share__pose">
            {posed.length > 1 && (
              <label className="tita-share__field">
                Exercício
                <select value={exerciseId} onChange={(event) => setExerciseId(event.target.value)}>
                  {posed.map((line) => (
                    <option key={line.exerciseId} value={line.exerciseId}>
                      {line.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <BodyToggle />
          </div>
        )}
        {chosen === 'foto' && photo && (
          <>
            {photo.width !== photo.height && (
              <label className="tita-share__field">
                Posição da foto
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={photoAt}
                  onChange={(event) => setPhotoAt(Number(event.target.value))}
                />
              </label>
            )}
            <Button variant="secondary" onClick={() => file.current?.click()}>
              Trocar foto
            </Button>
          </>
        )}
        {chosen === 'zoeira' && roast.text && (
          <Button variant="secondary" isLoading={roast.busy} onClick={() => void roast.ask()}>
            Manda outra
          </Button>
        )}
        {chosen === 'foto' && !photo && <p>A foto fica no seu aparelho.</p>}
        {chosen === 'transparente' && <p>Sem fundo, para colar por cima de uma foto no story.</p>}
        {snapshot.totalVolumeKg > 0 && (
          <label className="tita-share__check">
            <input
              type="checkbox"
              checked={showLoads}
              onChange={(event) => setShowLoads(event.target.checked)}
            />
            Mostrar as cargas
          </label>
        )}
      </div>
      <p className="tita-share__message" role="status">
        {message || (chosen === 'zoeira' && roast.error)}
      </p>
    </Dialog>
  );
};
