import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView, View } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { DiarySlotRef } from '@/lib/diary/useMealDiaryEditor';

const LONG_PRESS_MS = 160;
const EDGE_PX = 64;
const SCROLL_STEP_PX = 12;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const slotKey = (dayOfWeek: number, mealSlotId: number) => `${dayOfWeek}:${mealSlotId}`;

function measure(view: View | null): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!view) {
      resolve(null);
      return;
    }
    view.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}

/**
 * Long-press drag of a diary entry onto another slot in the open day cards.
 * Rows are measured once at drag start; scrolling during the drag is added as a delta.
 */
export function useDiarySlotDrag({
  scrollRef,
  rootRef,
  onDrop,
}: {
  scrollRef: RefObject<ScrollView | null>;
  rootRef: RefObject<View | null>;
  onDrop: (from: DiarySlotRef, to: DiarySlotRef) => void;
}) {
  const [dragging, setDragging] = useState<{ source: DiarySlotRef; dish: string } | null>(null);
  const [target, setTarget] = useState<DiarySlotRef | null>(null);

  const rows = useRef(new Map<string, { ref: DiarySlotRef; view: View }>());
  const rects = useRef<Array<{ ref: DiarySlotRef; rect: Rect }>>([]);
  const scrollY = useRef(0);
  const scrollYAtStart = useRef(0);
  const contentHeight = useRef(0);
  const viewport = useRef<Rect>({ x: 0, y: 0, width: 0, height: 0 });
  const finger = useRef({ x: 0, y: 0 });
  const targetRef = useRef<DiarySlotRef | null>(null);
  const sourceRef = useRef<DiarySlotRef | null>(null);
  const frame = useRef<number | null>(null);
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;

  const active = useSharedValue(false);
  const chipX = useSharedValue(0);
  const chipY = useSharedValue(0);
  const origin = useSharedValue({ x: 0, y: 0 });

  const registerSlot = useCallback(
    (dayOfWeek: number, mealSlotId: number, view: View | null) => {
      const key = slotKey(dayOfWeek, mealSlotId);
      if (view) {
        rows.current.set(key, { ref: { dayOfWeek, mealSlotId }, view });
      } else {
        rows.current.delete(key);
      }
    },
    []
  );

  const hitTest = useCallback(() => {
    const { x, y } = finger.current;
    const delta = scrollY.current - scrollYAtStart.current;
    const hit =
      rects.current.find(
        ({ rect }) =>
          x >= rect.x &&
          x <= rect.x + rect.width &&
          y >= rect.y - delta &&
          y <= rect.y - delta + rect.height
      )?.ref ?? null;
    const previous = targetRef.current;
    if (hit?.dayOfWeek !== previous?.dayOfWeek || hit?.mealSlotId !== previous?.mealSlotId) {
      targetRef.current = hit;
      setTarget(hit);
    }
  }, []);

  const stopAutoScroll = useCallback(() => {
    if (frame.current != null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
  }, []);

  const autoScroll = useCallback(() => {
    const { y, height } = viewport.current;
    const fingerY = finger.current.y;
    const step =
      fingerY < y + EDGE_PX ? -SCROLL_STEP_PX : fingerY > y + height - EDGE_PX ? SCROLL_STEP_PX : 0;
    const max = Math.max(0, contentHeight.current - height);
    const next = Math.min(max, Math.max(0, scrollY.current + step));
    if (next !== scrollY.current) {
      scrollY.current = next;
      scrollRef.current?.scrollTo({ y: next, animated: false });
      hitTest();
    }
    frame.current = requestAnimationFrame(autoScroll);
  }, [hitTest, scrollRef]);

  const begin = useCallback(
    async (dayOfWeek: number, mealSlotId: number, dish: string, x: number, y: number) => {
      finger.current = { x, y };
      sourceRef.current = { dayOfWeek, mealSlotId };
      const entries = [...rows.current.values()];
      const [rootRect, scrollRect, ...rowRects] = await Promise.all([
        measure(rootRef.current),
        measure(scrollRef.current as unknown as View | null),
        ...entries.map((entry) => measure(entry.view)),
      ]);
      if (!sourceRef.current) {
        return; // Released before measuring finished.
      }
      // Rows were measured at this offset; later scrolling is applied as a delta from here.
      scrollYAtStart.current = scrollY.current;
      origin.value = { x: rootRect?.x ?? 0, y: rootRect?.y ?? 0 };
      viewport.current = scrollRect ?? viewport.current;
      rects.current = entries.flatMap((entry, index) => {
        const rect = rowRects[index];
        return rect ? [{ ref: entry.ref, rect }] : [];
      });
      setDragging({ source: { dayOfWeek, mealSlotId }, dish });
      hitTest();
      stopAutoScroll();
      frame.current = requestAnimationFrame(autoScroll);
    },
    [autoScroll, hitTest, origin, rootRef, scrollRef, stopAutoScroll]
  );

  const move = useCallback(
    (x: number, y: number) => {
      finger.current = { x, y };
      hitTest();
    },
    [hitTest]
  );

  const finish = useCallback((commit: boolean) => {
    stopAutoScroll();
    const source = sourceRef.current;
    const to = targetRef.current;
    sourceRef.current = null;
    targetRef.current = null;
    rects.current = [];
    setDragging(null);
    setTarget(null);
    if (
      commit &&
      source &&
      to &&
      (source.dayOfWeek !== to.dayOfWeek || source.mealSlotId !== to.mealSlotId)
    ) {
      onDropRef.current(source, to);
    }
  }, [stopAutoScroll]);

  useEffect(() => stopAutoScroll, [stopAutoScroll]);

  const createGesture = useCallback(
    (dayOfWeek: number, mealSlotId: number, dish: string) => {
      const pan = Gesture.Pan()
        .maxPointers(1)
        .activateAfterLongPress(LONG_PRESS_MS)
        .shouldCancelWhenOutside(false)
        .onStart((event) => {
          'worklet';
          active.value = true;
          chipX.value = event.absoluteX;
          chipY.value = event.absoluteY;
          scheduleOnRN(begin, dayOfWeek, mealSlotId, dish, event.absoluteX, event.absoluteY);
        })
        .onUpdate((event) => {
          'worklet';
          if (!active.value) {
            return;
          }
          chipX.value = event.absoluteX;
          chipY.value = event.absoluteY;
          scheduleOnRN(move, event.absoluteX, event.absoluteY);
        })
        .onFinalize((_event, success) => {
          'worklet';
          if (!active.value) {
            return;
          }
          active.value = false;
          // A cancelled gesture (system interruption) clears the drag without moving anything.
          scheduleOnRN(finish, success);
        });
      return Gesture.Simultaneous(pan, Gesture.Native());
    },
    [active, begin, chipX, chipY, finish, move]
  );

  const chipStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: chipX.value - origin.value.x - 24 },
      { translateY: chipY.value - origin.value.y - 44 },
    ],
  }));

  const scrollProps = {
    scrollEnabled: dragging == null,
    scrollEventThrottle: 16,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollY.current = event.nativeEvent.contentOffset.y;
    },
    onContentSizeChange: (_width: number, height: number) => {
      contentHeight.current = height;
    },
  };

  return { dragging, target, registerSlot, createGesture, chipStyle, scrollProps };
}
