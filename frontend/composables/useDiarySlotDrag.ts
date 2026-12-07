export interface DiarySlotRef {
  dayOfWeek: number;
  mealSlotId: number;
}

export interface DiarySlotDragOptions {
  onDrop: (from: DiarySlotRef, to: DiarySlotRef) => void;
}

interface DragState extends DiarySlotRef {
  pointerId: number;
  startX: number;
  startY: number;
  isTouch: boolean;
  activated: boolean;
  holdTimer: ReturnType<typeof setTimeout> | null;
}

// Same defaults as useShoppingListSortable
const MOUSE_ACTIVATION_DISTANCE = 4;
const TOUCH_ACTIVATION_DELAY_MS = 160;
const TOUCH_ACTIVATION_DISTANCE = 6;
const AUTO_SCROLL_EDGE_PX = 48;
const AUTO_SCROLL_SPEED_PX = 12;

const slotFromElement = (element: Element | null): DiarySlotRef | null => {
  const row = element?.closest('[data-diary-slot]');
  if (!row) return null;
  const dayOfWeek = Number(row.getAttribute('data-day-of-week'));
  const mealSlotId = Number(row.getAttribute('data-meal-slot-id'));
  return Number.isFinite(dayOfWeek) && Number.isFinite(mealSlotId) ? { dayOfWeek, mealSlotId } : null;
};

const sameSlot = (a: DiarySlotRef | null, b: DiarySlotRef | null) =>
  !!a && !!b && a.dayOfWeek === b.dayOfWeek && a.mealSlotId === b.mealSlotId;

/**
 * Pointer drag between diary slots across open day cards. Starts from [data-diary-drag-handle]
 * inside a [data-diary-slot] row. A pointer that never activates is left to the handle's click.
 */
export function useDiarySlotDrag(options: DiarySlotDragOptions) {
  const dragSource = ref<DiarySlotRef | null>(null);
  const dropTarget = ref<DiarySlotRef | null>(null);
  const chip = ref<{ dish: string; x: number; y: number } | null>(null);
  // True after an activated drag until the next pointerdown, so the trailing click doesn't open "Move to…"
  const dragged = ref(false);

  let state: DragState | null = null;
  let autoScrollFrame: number | null = null;
  let lastPointer = { x: 0, y: 0 };

  const updateTarget = () => {
    const target = slotFromElement(document.elementFromPoint(lastPointer.x, lastPointer.y));
    dropTarget.value = target && !sameSlot(target, dragSource.value) ? target : null;
    if (chip.value) {
      chip.value = { ...chip.value, x: lastPointer.x, y: lastPointer.y };
    }
  };

  const tickAutoScroll = () => {
    if (!state?.activated) {
      autoScrollFrame = null;
      return;
    }
    let delta = 0;
    if (lastPointer.y < AUTO_SCROLL_EDGE_PX) {
      delta = -AUTO_SCROLL_SPEED_PX;
    } else if (lastPointer.y > window.innerHeight - AUTO_SCROLL_EDGE_PX) {
      delta = AUTO_SCROLL_SPEED_PX;
    }
    if (delta !== 0) {
      window.scrollBy(0, delta);
      updateTarget();
    }
    autoScrollFrame = requestAnimationFrame(tickAutoScroll);
  };

  const removeListeners = () => {
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handleCancel);
    window.removeEventListener('keydown', handleKeyDown);
  };

  const clearDrag = () => {
    removeListeners();
    if (autoScrollFrame != null) {
      cancelAnimationFrame(autoScrollFrame);
      autoScrollFrame = null;
    }
    if (state?.holdTimer) {
      clearTimeout(state.holdTimer);
    }
    document.body.style.removeProperty('user-select');
    document.body.style.removeProperty('touch-action');
    state = null;
    dragSource.value = null;
    dropTarget.value = null;
    chip.value = null;
  };

  const activate = (dish: string) => {
    if (!state) return;
    state.activated = true;
    dragged.value = true;
    dragSource.value = { dayOfWeek: state.dayOfWeek, mealSlotId: state.mealSlotId };
    chip.value = { dish, x: lastPointer.x, y: lastPointer.y };
    document.body.style.userSelect = 'none';
    document.body.style.touchAction = 'none';
    autoScrollFrame ??= requestAnimationFrame(tickAutoScroll);
  };

  let activeDish = '';

  function handlePointerMove(event: PointerEvent) {
    if (!state || event.pointerId !== state.pointerId) return;
    lastPointer = { x: event.clientX, y: event.clientY };
    if (!state.activated) {
      const distance = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
      if (state.isTouch) {
        // Moved before the hold finished: treat as a scroll, not a drag
        if (distance > TOUCH_ACTIVATION_DISTANCE * 2) clearDrag();
        return;
      }
      if (distance < MOUSE_ACTIVATION_DISTANCE) return;
      activate(activeDish);
    }
    if (event.cancelable) event.preventDefault();
    updateTarget();
  }

  function handlePointerUp(event: PointerEvent) {
    if (!state || event.pointerId !== state.pointerId) return;
    lastPointer = { x: event.clientX, y: event.clientY };
    const activated = state.activated;
    const from = dragSource.value;
    if (activated) updateTarget();
    const to = dropTarget.value;
    clearDrag();
    if (activated && from && to) {
      options.onDrop(from, to);
    }
  }

  function handleCancel() {
    clearDrag();
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') clearDrag();
  }

  const handlePointerDown = (event: PointerEvent) => {
    dragged.value = false;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const handle = (event.target as HTMLElement | null)?.closest?.('[data-diary-drag-handle]') as HTMLElement | null;
    const from = slotFromElement(handle);
    if (!handle || !from) return;

    clearDrag();
    activeDish = handle.getAttribute('data-dish') ?? '';
    lastPointer = { x: event.clientX, y: event.clientY };
    const isTouch = event.pointerType === 'touch' || event.pointerType === 'pen';
    state = {
      ...from,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      isTouch,
      activated: false,
      holdTimer: null,
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handleCancel);
    window.addEventListener('keydown', handleKeyDown);
    if (isTouch) {
      state.holdTimer = setTimeout(() => {
        if (state && !state.activated) activate(activeDish);
      }, TOUCH_ACTIVATION_DELAY_MS);
    }
  };

  onMounted(() => document.addEventListener('pointerdown', handlePointerDown));
  onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', handlePointerDown);
    clearDrag();
  });

  return { dragSource, dropTarget, chip, dragged };
}
