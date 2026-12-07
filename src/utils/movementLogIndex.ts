import type { MovementLogEntry } from '../types';

export function groupMovementLogsByItem(
  movementLogs: MovementLogEntry[],
  include: (log: MovementLogEntry) => boolean = () => true
): Map<string, MovementLogEntry[]> {
  const grouped = new Map<string, MovementLogEntry[]>();
  for (const log of movementLogs) {
    if (!log?.ItemID || !include(log)) continue;
    const itemLogs = grouped.get(log.ItemID);
    if (itemLogs) itemLogs.push(log);
    else grouped.set(log.ItemID, [log]);
  }
  return grouped;
}
