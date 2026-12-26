import React from 'react';
import { CrossIcon } from './icons.js';

type Variant = 'info' | 'warning' | 'error' | 'success';

export interface StatusBannerProps {
  type?: Variant;
  variant?: Variant;
  title?: string;
  message?: string;
  children?: React.ReactNode;
  action?: { label: string; onClick: () => void; testId?: string };
  onDismiss?: () => void;
  testId?: string;
}

export const StatusBanner: React.FC<StatusBannerProps> = ({
  type,
  variant = type ?? 'info',
  title,
  message,
  children,
  action,
  onDismiss,
  testId,
}) => (
  <div
    className="tita-status-banner"
    data-variant={variant}
    role={variant === 'error' ? 'alert' : 'status'}
    data-testid={testId}
  >
    <div>
      {title && <strong>{title}</strong>}
      {message ?? children}
    </div>
    {action && (
      <button type="button" onClick={action.onClick} data-testid={action.testId}>
        {action.label}
      </button>
    )}
    {onDismiss && (
      <button
        type="button"
        className="tita-icon-button"
        onClick={onDismiss}
        aria-label="Fechar aviso"
      >
        <CrossIcon size={20} />
      </button>
    )}
  </div>
);
