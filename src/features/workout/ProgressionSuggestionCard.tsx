import React, { useState } from 'react';
import type {
  ProgressionSuggestion,
  ProgressionSetSuggestion,
} from '../../domain/progression/types.js';
import { Button } from '../../ui/components/index.js';
import { progressionText } from '../../ui/progression-labels.js';
import { IntelligenceAction } from '../intelligence/IntelligenceAction.js';
import { progressionSummary } from '../../intelligence/summaries.js';

export interface ProgressionSuggestionCardProps {
  suggestion: ProgressionSuggestion;
  onApply: (
    suggestion: ProgressionSuggestion,
    customSets?: readonly ProgressionSetSuggestion[],
  ) => void;
  onIgnore: (suggestionId: string) => void;
}

export const ProgressionSuggestionCard: React.FC<ProgressionSuggestionCardProps> = ({
  suggestion,
  onApply,
  onIgnore,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editedSets, setEditedSets] = useState<ProgressionSetSuggestion[]>([
    ...suggestion.suggestedSets,
  ]);

  const handleApply = () => {
    if (isEditing) {
      onApply(suggestion, editedSets);
    } else {
      onApply(suggestion);
    }
  };

  const id = suggestion.exerciseId;
  const change = (index: number, updates: Partial<ProgressionSetSuggestion>) =>
    setEditedSets((sets) => sets.map((set, i) => (i === index ? { ...set, ...updates } : set)));

  return (
    <div className="tita-suggestion" data-testid={`progression-card-${id}`}>
      <p>
        <strong>{progressionText(suggestion.summary)}</strong>
      </p>
      <p className="tita-suggestion__evidence">{progressionText(suggestion.evidence)}</p>
      {isEditing && (
        <div className="tita-suggestion__sets">
          {editedSets.map((set, index) => (
            <div key={set.setNumber}>
              <span>Série {set.setNumber}</span>
              <input
                type="number"
                step="any"
                min="0"
                inputMode="decimal"
                value={set.weight}
                onChange={(event) => change(index, { weight: Number(event.target.value) || 0 })}
                aria-label={`Carga ajustada série ${set.setNumber}`}
              />
              <span>kg ×</span>
              <input
                type="number"
                min="0"
                inputMode="numeric"
                value={set.reps}
                onChange={(event) => change(index, { reps: Number(event.target.value) || 0 })}
                aria-label={`Reps ajustadas série ${set.setNumber}`}
              />
              <span>reps</span>
            </div>
          ))}
        </div>
      )}
      <div className="tita-suggestion__actions">
        <Button
          variant="secondary"
          onClick={handleApply}
          aria-label="Aplicar progressão sugerida"
          data-testid={`progression-apply-btn-${id}`}
        >
          Usar
        </Button>
        <Button
          variant="ghost"
          onClick={() => setIsEditing((editing) => !editing)}
          aria-label={isEditing ? 'Cancelar edição' : 'Editar sugestão'}
          data-testid={`progression-edit-btn-${id}`}
        >
          {isEditing ? 'Cancelar' : 'Ajustar'}
        </Button>
        <Button
          variant="ghost"
          onClick={() => onIgnore(suggestion.id)}
          aria-label="Ignorar sugestão de progressão"
          data-testid={`progression-ignore-btn-${id}`}
        >
          Ignorar
        </Button>
        <IntelligenceAction
          key={suggestion.id}
          label="Por que esta sugestão?"
          getSummary={() => progressionSummary(suggestion)}
        />
      </div>
    </div>
  );
};
