import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, CalendarIcon, TrophyIcon } from '../../ui/components/index.js';
import './plan.css';

/** Way in for the rest of the year, when the home does not show the review. */
export function YearLinks() {
  const navigate = useNavigate();
  return (
    <div className="tita-year-links">
      <Button
        variant="secondary"
        leftIcon={<CalendarIcon size={18} />}
        onClick={() => navigate('/year')}
      >
        Seu ano
      </Button>
      <Button
        variant="secondary"
        leftIcon={<TrophyIcon size={18} />}
        onClick={() => navigate('/plan')}
      >
        Plano do ano
      </Button>
    </div>
  );
}
