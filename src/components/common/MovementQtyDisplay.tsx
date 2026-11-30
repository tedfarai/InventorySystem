import React from 'react';
import { MovementLogEntry } from '../../types';

interface MovementQtyDisplayProps {
  movement: Pick<MovementLogEntry, 'Type' | 'Qty'>;
  className?: string;
}

export const MovementQtyDisplay: React.FC<MovementQtyDisplayProps> = ({
  movement,
  className = '',
}) => {
  if (movement.Type === 'DELIVERY') {
    return <span className={`text-blue-600 dark:text-blue-400 ${className}`}>+{movement.Qty}</span>;
  }

  if (movement.Type === 'ADJUSTMENT') {
    return movement.Qty > 0 ? (
      <span className={`text-emerald-600 dark:text-emerald-400 ${className}`}>+{movement.Qty}</span>
    ) : (
      <span className={`text-rose-600 dark:text-rose-400 ${className}`}>{movement.Qty}</span>
    );
  }

  return <span className={`text-slate-800 dark:text-slate-200 ${className}`}>-{movement.Qty}</span>;
};
