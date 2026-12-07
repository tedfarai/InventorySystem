import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activatePopover,
  deactivatePopover,
  getActivePopoverState,
  resetPopoverLayerManagerForTests,
  subscribePopoverClose,
} from '../popoverLayerManager';

test('activatePopover closes any previously open popover and places the newly clicked popover on top', () => {
  resetPopoverLayerManagerForTests();

  let tableClosed = 0;
  let userClosed = 0;
  const unsubTable = subscribePopoverClose('table-view-options', () => {
    tableClosed++;
  });
  const unsubUser = subscribePopoverClose('header-user-menu', () => {
    userClosed++;
  });

  const zTable = activatePopover('table-view-options');
  assert.equal(zTable, 1000);
  assert.equal(tableClosed, 0);
  assert.equal(userClosed, 1);

  const zUser = activatePopover('header-user-menu');
  assert.ok(zUser > zTable, 'newly activated user menu must sit strictly above previous popover');
  assert.equal(tableClosed, 1);
  assert.equal(userClosed, 1);
  assert.equal(getActivePopoverState().id, 'header-user-menu');

  deactivatePopover('header-user-menu');
  assert.equal(getActivePopoverState().id, null);
  assert.equal(getActivePopoverState().zIndex, 1000);

  unsubTable();
  unsubUser();
});

test('deactivatePopover ignores stale ids and preserves the currently active popover', () => {
  resetPopoverLayerManagerForTests();

  activatePopover('header-user-menu');
  deactivatePopover('table-view-options');

  assert.equal(getActivePopoverState().id, 'header-user-menu');
});
