const BASE_POPOVER_Z_INDEX = 1000;
const MAX_POPOVER_Z_INDEX = 1010;

type PopoverActivationListener = (activeId: string | null) => void;

let activePopoverId: string | null = null;
let currentZIndex = BASE_POPOVER_Z_INDEX;
const listeners = new Set<PopoverActivationListener>();

export function activatePopover(popoverId: string): number {
  if (activePopoverId === null) {
    currentZIndex = BASE_POPOVER_Z_INDEX;
  } else if (activePopoverId !== popoverId) {
    currentZIndex =
      currentZIndex < MAX_POPOVER_Z_INDEX ? currentZIndex + 1 : MAX_POPOVER_Z_INDEX;
  }

  activePopoverId = popoverId;
  listeners.forEach((listener) => listener(popoverId));
  return currentZIndex;
}

export function deactivatePopover(popoverId: string): void {
  if (activePopoverId !== popoverId) return;
  activePopoverId = null;
  currentZIndex = BASE_POPOVER_Z_INDEX;
  listeners.forEach((listener) => listener(null));
}

export function subscribePopoverClose(
  popoverId: string,
  onClose: () => void
): () => void {
  const listener: PopoverActivationListener = (nextActiveId) => {
    if (nextActiveId !== null && nextActiveId !== popoverId) {
      onClose();
    }
  };
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getActivePopoverState(): { id: string | null; zIndex: number } {
  return { id: activePopoverId, zIndex: currentZIndex };
}

export function resetPopoverLayerManagerForTests(): void {
  activePopoverId = null;
  currentZIndex = BASE_POPOVER_Z_INDEX;
  listeners.clear();
}
