import React from 'react';
import { NavLink } from 'react-router-dom';

const SECTIONS = [
  { path: '/consistency', label: 'Dias' },
  { path: '/progress', label: 'Cargas' },
  { path: '/history', label: 'Histórico' },
] as const;

/** As três leituras de "estou evoluindo?", na mesma entrada do menu. */
export function SectionNav() {
  return (
    <nav className="tita-segmented" aria-label="Constância, cargas e histórico">
      {SECTIONS.map(({ path, label }) => (
        <NavLink key={path} to={path}>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
