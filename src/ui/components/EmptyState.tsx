import React from 'react';
import { Button } from './Button.js';

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, action }) => (
  <div className="tita-empty-state" data-testid="empty-state">
    <h2>{title}</h2>
    <p>{description}</p>
    {action && <Button onClick={action.onClick}>{action.label}</Button>}
  </div>
);
