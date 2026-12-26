import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { YearService, type YearHomeState } from '../../services/year-service.js';
import { Button } from '../../ui/components/Button.js';
import { PlanProgressSummary } from './PlanProgressSummary.js';
import { YearBar } from './YearBar.js';
import { plural } from './format.js';
import './plan.css';

/** Home block: the running plan all year, and the year in review around New Year. */
export function YearHomeSection() {
  const navigate = useNavigate();
  const [state, setState] = useState<YearHomeState | null>(null);

  useEffect(() => {
    let live = true;
    new YearService()
      .getHomeState()
      .then((loaded) => live && setState(loaded))
      // The home still works without this block.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!state || (!state.review && !state.progress && !state.offerPlanYear)) return null;
  const { review, progress, offerPlanYear } = state;

  return (
    <div className="tita-year-home">
      {review && (
        <section data-testid="home-year-review">
          <span className="tita-home__label">SEU ANO DE TREINO</span>
          <h3>
            {review.year} em {plural(review.workouts, 'treino', 'treinos')}
          </h3>
          <YearBar year={review.year} weeks={review.weeks} />
          <div className="tita-year-home__actions">
            <Button onClick={() => navigate(`/year?year=${review.year}`)}>Ver meu ano</Button>
            {offerPlanYear && (
              <Button variant="secondary" onClick={() => navigate(`/plan?year=${offerPlanYear}`)}>
                Montar plano de {offerPlanYear}
              </Button>
            )}
          </div>
        </section>
      )}
      {!review && offerPlanYear && (
        <section data-testid="home-year-offer">
          <span className="tita-home__label">PLANO DE {offerPlanYear}</span>
          <h3>Quantos treinos cabem em {offerPlanYear}?</h3>
          <p>A sugestão sai da frequência que você já tem.</p>
          <div className="tita-year-home__actions">
            <Button variant="secondary" onClick={() => navigate(`/plan?year=${offerPlanYear}`)}>
              Montar plano
            </Button>
          </div>
        </section>
      )}
      {progress && (
        <section data-testid="home-year-plan">
          <span className="tita-home__label">PLANO DE {progress.plan.year}</span>
          <PlanProgressSummary progress={progress} />
          <div className="tita-year-home__actions">
            <Button
              variant="secondary"
              onClick={() => navigate(`/plan?year=${progress.plan.year}`)}
            >
              Ver plano
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
