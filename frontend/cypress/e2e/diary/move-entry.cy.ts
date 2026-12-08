const recipes = [
  { id: 41, name: 'Stew', portions: 4, ingredients: [] },
];

const today = ((new Date().getDay() + 6) % 7) + 1;
const pad = (value: number) => String(value).padStart(2, '0');
const mondayKey = (weekOffset: number) => {
  const date = new Date();
  date.setDate(date.getDate() - (today - 1) + weekOffset * 7);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// ponytail: next week has no past (collapsed) days, so every card is open and a drop target.
const entries = [
  { day_of_week: 1, meal_slot_id: 3, dish: 'Stew', recipe_id: 41, eater_ids: null },
  { day_of_week: 2, meal_slot_id: 3, dish: 'Tacos', recipe_id: null, eater_ids: null },
];

const slotRow = (day: number, mealSlotId: number) =>
  cy.get(`[data-diary-slot][data-day-of-week="${day}"][data-meal-slot-id="${mealSlotId}"]`);

const openDiary = (
  options: { flags?: Record<string, boolean>; entitlementsProfile?: 'premium' | 'free'; week?: string } = {}
) => {
  cy.mockApi({ recipes, diaryEntries: entries, entitlementsProfile: options.entitlementsProfile });
  cy.stubFeatureFlags(options.flags ?? { diary_drag: true });
  cy.loginViaUi();
  cy.location('pathname').should('eq', '/diary');
  cy.visitApp(`/diary?week=${options.week ?? mondayKey(1)}`);
};

const dragSlot = (from: [number, number], to: [number, number]) => {
  slotRow(...from).find('[data-diary-drag-handle]').then(($handle) => {
    const rect = $handle[0].getBoundingClientRect();
    const startX = rect.left + rect.width / 2;
    const startY = rect.top + rect.height / 2;
    slotRow(...to).then(($target) => {
      $target[0].scrollIntoView({ block: 'center' });
      const targetRect = $target[0].getBoundingClientRect();
      const endX = targetRect.left + 8;
      const endY = targetRect.top + targetRect.height / 2;
      const pointer = { pointerId: 1, button: 0, bubbles: true, cancelable: true, pointerType: 'mouse', force: true };
      // Re-measure the handle after scrolling the target into view
      const handleRect = $handle[0].getBoundingClientRect();
      cy.wrap($handle).trigger('pointerdown', {
        ...pointer,
        clientX: handleRect.left + handleRect.width / 2,
        clientY: handleRect.top + handleRect.height / 2,
      });
      cy.document().trigger('pointermove', { ...pointer, clientX: startX, clientY: startY + 8 });
      cy.document().trigger('pointermove', { ...pointer, clientX: endX, clientY: endY });
      cy.get('[data-testid="diary-drag-chip"]').should('contain.text', 'Stew');
      cy.document().trigger('pointerup', { ...pointer, clientX: endX, clientY: endY });
    });
  });
};

const expectMoveRequest = (targetDish: string | null, targetDay: number) => {
  cy.wait('@apiSyncMealDiaryDefault').its('request.body.slots').should((slots) => {
    expect(slots).to.have.length(2);
    expect(slots[0]).to.include({ day_of_week: targetDay, meal_slot_id: 3, dish: 'Stew', recipe_id: 41 });
    expect(slots[0].eater_ids).to.eq(null);
    expect(slots[0].baseline.dish).to.eq(targetDish);
    expect(slots[1]).to.include({ day_of_week: 1, meal_slot_id: 3, dish: targetDish });
    expect(slots[1].baseline).to.deep.eq({ dish: 'Stew', recipe_id: 41, eater_ids: null });
  });
};

describe('Diary move entry', () => {
  it('drags an entry onto an empty slot', () => {
    openDiary();
    slotRow(1, 3).should('contain.text', 'Stew');
    dragSlot([1, 3], [3, 3]);
    expectMoveRequest(null, 3);
    slotRow(3, 3).should('contain.text', 'Stew');
    slotRow(1, 3).should('not.contain.text', 'Stew').find('[data-diary-drag-handle]').should('not.exist');
  });

  it('swaps when dropped onto a filled slot', () => {
    openDiary();
    slotRow(1, 3).should('contain.text', 'Stew');
    dragSlot([1, 3], [2, 3]);
    expectMoveRequest('Tacos', 2);
    slotRow(2, 3).should('contain.text', 'Stew');
    slotRow(1, 3).should('contain.text', 'Tacos');
  });

  it('moves with only the keyboard', () => {
    openDiary();
    slotRow(1, 3).find('[data-diary-drag-handle]').focus().type('{enter}');
    cy.get('[data-testid="diary-move-modal"]').should('be.visible').and('contain.text', 'Move Stew to…');
    cy.get('[data-testid="move-target-2-3"]').should('contain.text', 'Swap with Tacos');
    cy.get('[data-testid="move-target-1-3"]').should('not.exist');
    cy.get('[data-testid="move-target-3-3"]').should('contain.text', 'Empty').focus().type('{enter}');
    expectMoveRequest(null, 3);
    cy.get('[data-testid="diary-move-modal"]').should('not.be.visible');
    slotRow(3, 3).should('contain.text', 'Stew');
  });

  it('shows no handle on a read-only week', () => {
    openDiary({ entitlementsProfile: 'free', week: mondayKey(-1) });
    cy.wait('@apiGetMealDiary');
    cy.get('[data-testid="diary-week-read-only-alert"]').should('be.visible');
    // Past days may start collapsed; open any card that isn't showing its slots
    cy.get('[data-testid="day-food-plan-card"]').each(($card) => {
      if (!$card.find('[data-diary-slot]').length) {
        cy.wrap($card).find('[data-testid="day-card-toggle"]').click();
      }
    });
    slotRow(1, 3).should('contain.text', 'Stew');
    cy.get('[data-diary-drag-handle]').should('not.exist');
  });

  it('shows no handle with the flag off', () => {
    openDiary({ flags: { diary_drag: false } });
    slotRow(1, 3).should('contain.text', 'Stew');
    cy.get('[data-diary-drag-handle]').should('not.exist');
  });
});
