import type { CSSProperties } from 'react';
import { Link as RouterLink } from 'react-router-dom';

const HUES = [265, 205, 150, 25, 335, 45, 175, 300, 100, 5];

export function epicStyle(number: number): CSSProperties {
  return { '--ec': HUES[(number - 1) % HUES.length] } as CSSProperties;
}

export function epicHue(number: number): number {
  return HUES[(number - 1) % HUES.length];
}

export function EpicChip({
  projectKey,
  number,
  name,
}: {
  projectKey: string;
  number: number;
  name: string;
}) {
  return (
    <RouterLink
      to={`/projects/${projectKey}/epics/${number}`}
      title={`Epic ${number}: ${name}`}
      draggable={false}
      style={epicStyle(number)}
      className="epic-chip"
    >
      Epic {number}
    </RouterLink>
  );
}
