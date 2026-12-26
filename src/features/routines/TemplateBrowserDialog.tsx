import React, { useState } from 'react';
import { builtinExerciseName, builtinSplitLabel } from '../../data/builtin-display.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { TemplateService } from '../../services/template-service.js';
import { Button, Dialog, StatusBanner } from '../../ui/components/index.js';
import { ArrowRightIcon } from '../../ui/components/icons.js';
import './templates.css';

interface TemplateBrowserDialogProps {
  isOpen: boolean;
  onClose: () => void;
  templateService: TemplateService;
  onTemplateCloned: () => void;
}

/** Fichas prontas. Escolher uma cria cópias que a pessoa edita como quiser. */
export const TemplateBrowserDialog: React.FC<TemplateBrowserDialogProps> = ({
  isOpen,
  onClose,
  templateService,
  onTemplateCloned,
}) => {
  const templates = templateService.getTemplates();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const selected = templates.find(({ id }) => id === selectedId);

  const close = () => {
    setSelectedId(null);
    setFailed(false);
    onClose();
  };
  const choose = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await templateService.cloneTemplateToUserProgram(selected!.id);
      onTemplateCloned();
      close();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={close}
      title={selected ? selected.name : 'Fichas prontas'}
      className="tita-templates"
      footer={
        selected && (
          <>
            <Button variant="secondary" onClick={() => setSelectedId(null)}>
              Ver outras
            </Button>
            <Button
              onClick={() => void choose()}
              isLoading={saving}
              data-testid="clone-selected-template-btn"
            >
              Usar esta ficha
            </Button>
          </>
        )
      }
    >
      {failed && <StatusBanner type="error" message="A ficha não foi criada. Tente de novo." />}
      {selected ? (
        <div className="tita-templates__detail">
          <p>{selected.description}</p>
          {selected.routines.map((routine, index) => (
            <section key={index}>
              <h3>{routine.name}</h3>
              <ul>
                {routine.exercises.map((slot, position) => (
                  <li key={position}>
                    <ExerciseThumb exerciseId={slot.defaultExerciseId} />
                    <span>
                      <strong>
                        {builtinExerciseName(slot.defaultExerciseId, slot.defaultExerciseName)}
                      </strong>
                      <span>
                        {slot.targetSets} séries de{' '}
                        {slot.minReps === slot.maxReps
                          ? slot.minReps
                          : `${slot.minReps} a ${slot.maxReps}`}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <ul className="tita-templates__list">
          {templates.map((template) => (
            <li key={template.id}>
              <button
                type="button"
                onClick={() => setSelectedId(template.id)}
                data-testid={`preview-template-${template.id}`}
              >
                <span>
                  <strong>{template.name}</strong>
                  <span>
                    {builtinSplitLabel(template.splitType)}, {template.daysPerWeek} dias por semana,
                    cerca de {template.estimatedSessionDurationMinutes} min
                  </span>
                </span>
                <ArrowRightIcon size={20} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
};
