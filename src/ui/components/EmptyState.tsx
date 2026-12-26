import React from 'react';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { Button } from './Button.js';

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: { label: string; onClick: () => void; testId?: string };
  /** Exercício mostrado ao lado do texto. */
  exerciseId?: string;
  /** Caminhos secundários, como texto. */
  children?: React.ReactNode;
  as?: 'h1' | 'h2';
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  action,
  exerciseId,
  children,
  as: Heading = 'h2',
}) => (
  <div className="tita-empty-state" data-testid="empty-state" data-image={exerciseId && true}>
    {exerciseId && <ExerciseThumb exerciseId={exerciseId} eager />}
    <div>
      <Heading className={Heading === 'h1' ? 'tita-page-title' : undefined}>{title}</Heading>
      <p>{description}</p>
      {action && (
        <Button size="lg" onClick={action.onClick} data-testid={action.testId}>
          {action.label}
        </Button>
      )}
      {children && <div className="tita-empty-state__links">{children}</div>}
    </div>
  </div>
);
