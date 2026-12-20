// What the instance panel of a component tells each of its prop fields (propPresentation.ts): the name the prop goes
// by, and where its link opens when the component keeps that in a prop beside it. Only a component's props are
// presented this way; an element's attributes have no provider and keep their code names (`href`, `aria-label`),
// which are what a person looks for there.
import { createContext, useContext } from 'react';
import type { LinkOpenIn } from './LinkField';

export interface PropPresentation {
  /** The prop's label in the interface's language. */
  readonly labelOf: (name: string) => string;
  /** The "Open in" of a link prop, or undefined when the component has no prop for it. */
  readonly openInOf: (name: string) => LinkOpenIn | undefined;
}

export const PropPresentationContext = createContext<PropPresentation | undefined>(undefined);

/** What a field calls its prop: the component's label for it on an instance, the code name anywhere else. */
export function usePropLabel(name: string): string {
  return useContext(PropPresentationContext)?.labelOf(name) ?? name;
}
