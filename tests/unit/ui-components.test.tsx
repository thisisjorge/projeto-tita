import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Button,
  Field,
  SetRow,
  Dialog,
  StatusBanner,
  EmptyState,
} from '../../src/ui/components/index.js';

describe('UI Core Components (REQ-8)', () => {
  describe('Button', () => {
    it('renders with default variant and type="button"', () => {
      const html = renderToStaticMarkup(<Button>Salvar</Button>);
      expect(html).toContain('class="tita-button tita-button--primary tita-button--md"');
      expect(html).toContain('type="button"');
      expect(html).toContain('Salvar');
    });

    it('renders different variants, sizes, and aria-busy when loading', () => {
      const html = renderToStaticMarkup(
        <Button variant="danger" size="lg" loading>
          Excluir
        </Button>,
      );
      expect(html).toContain('tita-button--danger');
      expect(html).toContain('tita-button--lg');
      expect(html).toContain('aria-busy="true"');
      expect(html).toContain('disabled=""');
    });
  });

  describe('Field', () => {
    it('associates label with input and renders helper text', () => {
      const html = renderToStaticMarkup(
        <Field id="username" label="Nome do Atleta" helperText="Como prefere ser chamado" />,
      );
      expect(html).toContain('<label for="username"');
      expect(html).toContain('Nome do Atleta');
      expect(html).toContain('id="username"');
      expect(html).toContain('aria-describedby="username-helper"');
      expect(html).toContain('Como prefere ser chamado');
    });

    it('marks input as invalid and displays error text', () => {
      const html = renderToStaticMarkup(
        <Field
          id="email"
          label="Email"
          error="Email inválido"
          value="invalid"
          onChange={() => {}}
        />,
      );
      expect(html).toContain('aria-invalid="true"');
      expect(html).toContain('aria-describedby="email-error"');
      expect(html).toContain('Email inválido');
      expect(html).toContain('tita-field__input--error');
    });
  });

  describe('Dialog', () => {
    it('renders accessible modal dialog when open', () => {
      const html = renderToStaticMarkup(
        <Dialog
          isOpen={true}
          title="Descartar Treino?"
          onClose={() => {}}
          footer={<button type="button">Confirmar</button>}
        >
          <p>Seus dados não salvos serão perdidos.</p>
        </Dialog>,
      );
      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');
      expect(html).toContain('Descartar Treino?');
      expect(html).toContain('aria-label="Fechar janela"');
    });

    it('does not render content when closed', () => {
      const html = renderToStaticMarkup(
        <Dialog isOpen={false} title="Janela Oculta" onClose={() => {}}>
          <p>Conteúdo</p>
        </Dialog>,
      );
      expect(html).toBe('');
    });
  });

  describe('StatusBanner', () => {
    it('renders status message with appropriate role', () => {
      const htmlInfo = renderToStaticMarkup(
        <StatusBanner variant="info">Modo Offline ativado</StatusBanner>,
      );
      expect(htmlInfo).toContain('role="status"');
      expect(htmlInfo).toContain('data-variant="info"');

      const htmlError = renderToStaticMarkup(
        <StatusBanner variant="error">Falha ao salvar treino</StatusBanner>,
      );
      expect(htmlError).toContain('role="alert"');
      expect(htmlError).toContain('data-variant="error"');
    });
  });

  describe('SetRow', () => {
    it('mostra carga, repetições e o botão de concluir', () => {
      const html = renderToStaticMarkup(
        <SetRow setNumber={1} weight={100} reps={8} current previousPerformance="95 kg × 8" />,
      );
      expect(html).toContain('value="100"');
      expect(html).toContain('value="8"');
      expect(html).toContain('95 kg × 8');
      expect(html).toContain('data-testid="complete-set-btn-1"');
    });

    it('0 é um valor, e não campo vazio', () => {
      const html = renderToStaticMarkup(<SetRow setNumber={1} weight={0} reps={8} />);
      expect(html).toContain('value="0"');
    });

    it('marca a série feita', () => {
      const html = renderToStaticMarkup(<SetRow setNumber={2} weight={100} reps={8} completed />);
      expect(html).toContain('data-done="true"');
    });
  });

  describe('EmptyState', () => {
    it('tem título, texto e uma ação só', () => {
      const html = renderToStaticMarkup(
        <EmptyState
          title="Nada por aqui"
          description="Seus treinos aparecem depois do primeiro."
          action={{ label: 'Começar', onClick: () => {} }}
        />,
      );
      expect(html).toContain('Nada por aqui');
      expect(html).toContain('Seus treinos aparecem depois do primeiro.');
      expect(html.match(/<button/g)).toHaveLength(1);
    });
  });
});
