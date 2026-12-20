// Which sections of a component's props are closed (ComponentPropFields.tsx), remembered per component across
// selections, projects and restarts. A per-viewer convenience, so it lives in localStorage as the Settings group's
// state does (elementState.ts); storage that is denied or holds anything else means every section is open.
//
// The stored text is the app's own, but it is read as untrusted: anything that is not a list of names per component
// is left out. Only closed sections are kept, and a component with none is forgotten, so it holds what a person closed.
import { useCallback, useState } from 'react';
import { PLATFORM_LIMITS } from '../../../shared/core/limits';
import { toArray, toRecord } from '../../../shared/core/record';

const STORAGE_KEY = 'stacki.props.sectionsClosed';

type Closed = ReadonlyMap<string, readonly string[]>;

/** The closed sections by component, from the stored text; anything that is not that shape is left out. */
export function parseClosedSections(text: string | undefined): Closed {
  if (text === undefined || text.length > PLATFORM_LIMITS.stringUnitsMax) {
    return new Map();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return new Map();
  }
  const record = toRecord(parsed);
  const out = new Map<string, readonly string[]>();
  for (const [component, value] of Object.entries(record ?? {})) {
    const keys = (toArray(value) ?? []).filter((key): key is string => typeof key === 'string');
    if (keys.length > 0) {
      out.set(component, keys);
    }
  }
  return out;
}

/** `closed` with one component's section opened or closed; a component with nothing closed is forgotten. */
export function withSectionToggled(closed: Closed, component: string, section: string): Closed {
  const now = closed.get(component) ?? [];
  const next = now.includes(section) ? now.filter((key) => key !== section) : [...now, section];
  const out = new Map([...closed].filter(([name]) => name !== component));
  if (next.length > 0) {
    out.set(component, next);
  }
  return out;
}

let closedNow: Closed | undefined;

function readClosed(): Closed {
  if (closedNow === undefined) {
    try {
      closedNow = parseClosedSections(localStorage.getItem(STORAGE_KEY) ?? undefined);
    } catch {
      closedNow = new Map();
    }
  }
  return closedNow;
}

function storeClosed(closed: Closed): void {
  closedNow = closed;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(closed)));
  } catch {
    // Losing an optional preference must not interrupt editing.
  }
}

/** The closed sections of `component`, and the toggle that opens or closes one and remembers it. */
export function useClosedSections(component: string): readonly [readonly string[], (section: string) => void] {
  const [closed, setClosed] = useState(readClosed);
  const toggle = useCallback(
    (section: string) => {
      const next = withSectionToggled(readClosed(), component, section);
      storeClosed(next);
      setClosed(next);
    },
    [component],
  );
  return [closed.get(component) ?? NO_SECTIONS, toggle];
}

const NO_SECTIONS: readonly string[] = [];
