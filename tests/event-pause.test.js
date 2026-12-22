// Round 5: event/modal pause state machine (Ian's bug report).
// playing -> event (held) -> decide -> playing
// paused  -> event (held) -> decide -> paused
// manual unpause during event stands; queued events restore at queue end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPauseMachine, modalOpened, modalClosed, userToggled, resetPauseMachine }
  from '../src/pause-state.js';

test('playing -> event holds clock -> decision resumes playing at prior speed', () => {
  const m = createPauseMachine();
  assert.equal(modalOpened(m, { paused: false, speed: 3 }), true); // force pause
  assert.deepEqual(modalClosed(m), { paused: false, speed: 3 });
});

test('paused -> event holds clock -> decision stays paused', () => {
  const m = createPauseMachine();
  assert.equal(modalOpened(m, { paused: true, speed: 2 }), true);
  assert.deepEqual(modalClosed(m), { paused: true, speed: 2 });
});

test('manual unpause during event: choice stands after decision', () => {
  const m = createPauseMachine();
  modalOpened(m, { paused: true, speed: 2 });
  userToggled(m); // user unpauses behind the modal
  assert.equal(modalClosed(m), null); // no restore override
});

test('manual pause during event (was playing): choice stands', () => {
  const m = createPauseMachine();
  modalOpened(m, { paused: false, speed: 5 });
  userToggled(m); // user unpaused, then paused again - still their call
  userToggled(m);
  assert.equal(modalClosed(m), null);
});

test('queued events: restore only after queue empties, prior state is pre-queue', () => {
  const m = createPauseMachine();
  assert.equal(modalOpened(m, { paused: false, speed: 4 }), true);
  // Second event opens while first is up: must not record the forced pause.
  assert.equal(modalOpened(m, { paused: true, speed: 4 }), null);
  assert.equal(modalClosed(m), null); // one still queued
  assert.deepEqual(modalClosed(m), { paused: false, speed: 4 });
});

test('override during queued events still stands at queue end', () => {
  const m = createPauseMachine();
  modalOpened(m, { paused: false, speed: 1 });
  modalOpened(m, { paused: true, speed: 1 });
  userToggled(m);
  assert.equal(modalClosed(m), null);
  assert.equal(modalClosed(m), null);
});

test('toggle outside a modal does not poison the next event', () => {
  const m = createPauseMachine();
  userToggled(m);
  modalOpened(m, { paused: false, speed: 2 });
  assert.deepEqual(modalClosed(m), { paused: false, speed: 2 });
});

test('close with nothing open and reset are safe no-ops', () => {
  const m = createPauseMachine();
  assert.equal(modalClosed(m), null);
  modalOpened(m, { paused: false, speed: 2 });
  resetPauseMachine(m);
  assert.equal(modalClosed(m), null);
  modalOpened(m, { paused: true, speed: 3 });
  assert.deepEqual(modalClosed(m), { paused: true, speed: 3 });
});
