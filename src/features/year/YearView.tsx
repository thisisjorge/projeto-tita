import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { defaultPlanYear, weightComparisons } from '../../domain/year/index.js';
import { fileShareAdapter } from '../../platform/file-share-adapter.js';
import { isNativePlatform } from '../../platform/platform-detector.js';
import { YearService, type YearReviewResult } from '../../services/year-service.js';
import { ArrowLeftIcon, ArrowRightIcon, Button, CrossIcon } from '../../ui/components/index.js';
import {
  FavoriteScene,
  OpeningScene,
  PosterScene,
  RecordsScene,
  StreakScene,
  TotalsScene,
  WeightScene,
  availableScenes,
} from './scenes.js';
import { renderYearCard } from './year-card.js';
import './year.css';

const SWIPE = 48;

export const YearView: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const requested = Number(params.get('year')) || undefined;

  const [result, setResult] = useState<YearReviewResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState(0);
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null);
  const [cardFailed, setCardFailed] = useState(false);
  const stage = useRef<HTMLElement>(null);
  const press = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let live = true;
    setResult(null);
    setIndex(0);
    setSelected(0);
    new YearService()
      .getReview(requested)
      .then((loaded) => live && setResult(loaded))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [requested]);

  const review = result?.review;
  const comparisons = useMemo(() => weightComparisons(review?.volumeKg ?? 0), [review]);
  const scenes = useMemo(
    () => (review ? availableScenes(review, comparisons.length) : []),
    [review, comparisons],
  );
  const scene = scenes[index];

  // The image is ready before the tap: browsers only open the share sheet right after one.
  useEffect(() => {
    if (!review || scene !== 'poster') return;
    let url = '';
    let live = true;
    setCardFailed(false);
    renderYearCard(review, comparisons[selected] ?? null)
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setCard({ blob, url });
      })
      .catch(() => live && setCardFailed(true));
    return () => {
      live = false;
      setCard(null);
      if (url) URL.revokeObjectURL(url);
    };
  }, [review, scene, comparisons, selected]);

  useEffect(() => {
    stage.current?.scrollTo(0, 0);
    stage.current?.querySelector('h1')?.focus({ preventScroll: true });
  }, [scene]);

  const close = useCallback(() => {
    if (location.key === 'default') navigate('/');
    else navigate(-1);
  }, [location.key, navigate]);

  const go = useCallback(
    (step: number) =>
      setIndex((current) => Math.min(scenes.length - 1, Math.max(0, current + step))),
    [scenes.length],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLSelectElement) return;
      if (event.key === 'Escape') close();
      else if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, go]);

  // Tap on the sides or swipe, as in stories. The buttons below do the same for everyone else.
  const release = (event: React.PointerEvent) => {
    const start = press.current;
    press.current = null;
    if (!start || (event.target as Element).closest('button, select, a, img')) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
    else if (Math.hypot(dx, dy) < 10 && !window.getSelection()?.toString()) {
      const box = event.currentTarget.getBoundingClientRect();
      go(event.clientX - box.left < box.width * 0.3 ? -1 : 1);
    }
  };

  const fileName = `tita-meu-ano-${review?.year}.png`;
  const planYear = defaultPlanYear(new Date());

  return (
    <div className={`tita-year${scene === 'weight' ? ' is-green' : ''}`} data-testid="year-view">
      <header className="tita-year__top">
        <div className="tita-year__steps" aria-hidden="true">
          {scenes.map((id, step) => (
            <i key={id} className={step <= index ? 'is-done' : undefined} />
          ))}
        </div>
        <div className="tita-year__bar">
          {result && result.years.length > 1 && index === 0 ? (
            <label>
              <span className="sr-only">Ano</span>
              <select
                value={result.review.year}
                onChange={(event) => setParams({ year: event.target.value }, { replace: true })}
              >
                {result.years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span>
              {scenes.length > 0 && (
                <>
                  <span className="sr-only">Cena </span>
                  {index + 1} de {scenes.length}
                </>
              )}
            </span>
          )}
          <button type="button" onClick={close} aria-label="Fechar">
            <CrossIcon size={22} />
          </button>
        </div>
      </header>

      <main
        ref={stage}
        className={`tita-year__stage is-${scene ?? 'message'}`}
        key={scene}
        onPointerDown={(event) => {
          press.current = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
        }}
        onPointerCancel={() => {
          press.current = null;
        }}
        onPointerUp={release}
      >
        {failed && (
          <p role="alert">Não foi possível ler seus treinos agora. Feche e tente de novo.</p>
        )}
        {!failed && !result && <p role="status">Somando seus treinos…</p>}
        {review && scenes.length === 0 && (
          <>
            <h1 tabIndex={-1} className="tita-year__name">
              {review.year} ainda não tem treino
            </h1>
            <p className="tita-year__lead">
              Quando você concluir o primeiro, seu ano começa a ser montado aqui.
            </p>
            <div>
              <Button onClick={() => navigate('/')}>Ir para o treino</Button>
            </div>
          </>
        )}
        {review && scene === 'opening' && <OpeningScene review={review} />}
        {review && scene === 'totals' && <TotalsScene review={review} />}
        {review && scene === 'streak' && <StreakScene review={review} />}
        {review && scene === 'weight' && (
          <WeightScene
            review={review}
            comparisons={comparisons}
            selected={selected}
            onSelect={setSelected}
          />
        )}
        {review && scene === 'records' && <RecordsScene review={review} />}
        {review && scene === 'favorite' && <FavoriteScene review={review} />}
        {review && scene === 'poster' && (
          <PosterScene
            review={review}
            preview={card?.url ?? null}
            failed={cardFailed}
            canSave={!isNativePlatform()}
            canShare={isNativePlatform() || fileShareAdapter.canShareImage()}
            onSave={() => {
              fileShareAdapter.saveImage(card!.blob, fileName);
              return 'Imagem salva nos downloads.';
            }}
            onShare={async () => {
              const outcome = await fileShareAdapter.shareImage(card!.blob, fileName);
              if (outcome === 'unavailable') return 'Não deu para abrir o compartilhamento.';
              return '';
            }}
            planLabel={`Plano de ${planYear}`}
            onPlan={() => navigate(`/plan?year=${planYear}`)}
          />
        )}
      </main>

      {scenes.length > 0 && (
        <nav className="tita-year__nav" aria-label="Cenas">
          <Button
            variant="secondary"
            onClick={() => go(-1)}
            disabled={index === 0}
            aria-label="Cena anterior"
          >
            <ArrowLeftIcon size={20} />
          </Button>
          {index < scenes.length - 1 ? (
            <Button
              className="tita-year__next"
              onClick={() => go(1)}
              rightIcon={<ArrowRightIcon size={20} />}
              data-testid="year-next"
            >
              Continuar
            </Button>
          ) : (
            <Button className="tita-year__next" variant="secondary" onClick={close}>
              Fechar
            </Button>
          )}
        </nav>
      )}
    </div>
  );
};
