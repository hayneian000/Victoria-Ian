// Event/modal pause state machine (round 5, Ian's bug report).
//
// Desired behaviour:
//   playing -> event pops up (paused during event unless user unpauses)
//           -> user decides -> playing
//   paused  -> event pops up (paused during event unless user unpauses)
//           -> user decides -> paused
// If the user manually toggles pause/speed while an interruptive modal is
// open, that choice stands: closing the modal must not override it.
// Queued interruptive modals restore only after the queue empties.
//
// Pure and DOM-free so tests/event-pause.test.js can pin every branch;
// src/ui.js owns the actual G.paused/G.speed and calls into this.
export function createPauseMachine() {
  return {
    depth: 0,          // interruptive modals currently open (queue depth)
    priorPaused: null, // running state before the first modal opened
    priorSpeed: null,
    userOverrode: false, // user toggled pause/speed while a modal was open
  };
}

// An interruptive modal opens. Returns the paused value to apply now
// (always true: the clock holds while deciding), or null if a modal was
// already open (queued event: keep the original prior state, do not
// re-record the forced pause as the user's prior state).
export function modalOpened(m, current) {
  m.depth += 1;
  if (m.depth > 1) return null;
  m.priorPaused = !!current.paused;
  m.priorSpeed = current.speed;
  m.userOverrode = false;
  return true;
}

// User explicitly toggled pause or changed speed (which unpauses).
// Only meaningful while a modal is open; outside, it is just normal play.
export function userToggled(m) {
  if (m.depth > 0) m.userOverrode = true;
}

// An interruptive modal closes (decision made / dismissed). Returns
// {paused, speed} to restore, or null to leave the clock as-is: either
// more modals are queued, or the user overrode during the modal and
// their choice stands.
export function modalClosed(m) {
  if (m.depth <= 0) return null;
  m.depth -= 1;
  if (m.depth > 0) return null;
  const restore = m.userOverrode
    ? null
    : { paused: m.priorPaused, speed: m.priorSpeed };
  m.priorPaused = null;
  m.priorSpeed = null;
  m.userOverrode = false;
  return restore;
}

// Hard reset (new game / load / restart): forget any modal bookkeeping.
export function resetPauseMachine(m) {
  m.depth = 0;
  m.priorPaused = null;
  m.priorSpeed = null;
  m.userOverrode = false;
}
