// What a host adds to a prop's row in the Settings panel, by prop name: a toggle beside the {} button, and a reason
// the value cannot be changed here (the control is then greyed out and takes no input, the added toggle still does).
// The component canvas gives each prop that can be split into frames its own-frames toggle this way
// (src/app/shell/canvasFrameSettings.tsx); nowhere else provides one, so the rows are as they always were.
//
// The host describes the toggle and the row draws it (PropFieldLabel.tsx PropFieldExtraAction) as the {} button is
// drawn, the same element and classes in the same place, so the two share one size, centre and hover in every state.
import { createContext, useContext, type ReactNode } from 'react';

export interface PropFieldAction {
  /** A 12px icon, the size of the {} button's. */
  readonly icon: ReactNode;
  /** The toggle's name and its tooltip: what a press does now. */
  readonly label: string;
  readonly pressed: boolean;
  /** A press is refused (a limit is reached): the toggle stays pressable and says why when pressed. */
  readonly refused: boolean;
  readonly onPress: () => void;
}

export interface PropFieldExtra {
  readonly action?: PropFieldAction;
  readonly lockedReason?: string;
  /** Where the value shown comes from when it is not simply this field's own: the label says so on hover. */
  readonly provenance?: PropFieldProvenance;
  /**
   * The several things the field edits hold different values (a canvas field over frames that differ): the field shows
   * this word where a value would be, and no choice is marked; whatever is set then goes to all of them.
   */
  readonly mixed?: string;
  /**
   * Reset as the host does it, in place of clearing this field's own value: offered even where nothing is set here (a
   * canvas field over frames that keep their own values, which Reset gives the field's value).
   */
  readonly reset?: () => void;
  /**
   * The host's value for this field is not set (a loop item's CMS data leaves the key out:
   * src/app/shell/dynamicFieldStates.ts): the field is the empty one for its kind, its label and the field dimmed until
   * it takes focus; Reset has nothing to clear, and a required field is not dimmed but warns that it is missing.
   */
  readonly unset?: boolean;
  /**
   * What the host knows about each chip the field draws, as the attribute the window's chip watcher reads
   * (src/ui/chipKind/chipHostFacts.ts): each chip's kind, its value for the tooltip, and its Not set state.
   */
  readonly chipFacts?: string;
  /**
   * The prop's value is a translation call (`t("card.title")`) the host can read (src/app/shell/translationFields.ts):
   * the field is the text of the language the canvas shows instead of the code, written to that language's entry.
   */
  readonly translation?: PropFieldTranslation | undefined;
  /**
   * The translation calls inside the prop's value, where the value is not one itself: a list's items and an object's
   * fields (`segments={[{ value: txt("a") }]}`, a default of `[t("a", locale), …]`). Each item's field that is such a
   * call is then the same text field, and a row reads as its words.
   */
  readonly translations?: PropFieldTranslations | undefined;
  /**
   * A text the prop's code hands on to other code: the alt text in `image={bild("hero", txt("alt.hero"))}`. The code
   * stays the prop's value and is drawn as it always is; the text is a field of its own under it.
   */
  readonly translationInside?: PropFieldTranslation | undefined;
  /**
   * The prop is a link to a page written as the site's helper call (`localizedPath("/about", locale)`, localizedLink.ts),
   * and the host read that the call is handed the language of the request: the link field shows it as a Page link.
   */
  readonly localizedLink?: PropFieldLocalizedLink | undefined;
}

/** A link's helper call as the host read it: the code, and whether it is the instance's own value or the component's default. */
export interface PropFieldLocalizedLink {
  readonly expression: string;
  readonly origin: 'value' | 'default';
  /** For a default: the open page can write the same call on the instance (it has the helper and the language). */
  readonly instanceCall?: boolean | undefined;
}

/** The translation calls a prop's value holds, as its host read them. */
export interface PropFieldTranslations {
  /** The translation a call reads, by the call as the value writes it (`txt("about.title")`); undefined for any other code. */
  readonly of: (expression: string) => PropFieldTranslation | undefined;
  /** The first translation among the calls some code holds (`bild("hero", txt("alt.hero"))` holds the picture's alt text). */
  readonly within: (code: string) => PropFieldTranslation | undefined;
}

/**
 * A translation as a field. `own`: the language shown has its own words (the label takes the accent, as an override
 * does). `inherited`: it shows the primary language's words, and typing creates its own. `primary`: the language shown
 * is the primary one, the source the others inherit from.
 */
export interface PropFieldTranslation {
  /** The language's words: its own, or the primary's while it inherits. Empty for an entry that holds no words. */
  readonly value: string;
  /** What an empty field stands for: the primary language's words, which the page shows in their place. */
  readonly placeholder: string;
  readonly state: 'primary' | 'own' | 'inherited';
  /** What the field is called where the prop's own name says little to the person (`set:html` is the element's content). */
  readonly label?: string;
  /** Whose words these are ("Inherited from Deutsch"): the label's tooltip. */
  readonly note: string;
  /** The key and the file the words are written to, in the "?" beside the label. */
  readonly tip: string;
  /**
   * Writes the words to the language's entry and says how it went, so words the host refused can be tried again.
   * Undefined: they cannot be written from here, and `note` says why.
   */
  readonly onCommit: ((value: string) => Promise<PropFieldTranslationOutcome>) | undefined;
  /** Takes the language's own words out again, so it inherits. Undefined where there is nothing to take out. */
  readonly onReset: (() => void) | undefined;
}

export type PropFieldTranslationOutcome = 'written' | 'refused';

/**
 * `inherited`: nothing is set here and the label turns orange. `noted`: set here, with something to say about it.
 * `given`: nothing is set here either, but the value is the field's own as far as the person is concerned (a component
 * default): the label is marked as set. Neither `inherited` nor `given` offers Reset, since there is nothing here for it
 * to clear; the tip says where the value is set instead.
 */
export interface PropFieldProvenance {
  readonly tone: 'inherited' | 'noted' | 'given';
  readonly tip: string;
}

/** Whether a field's label offers Reset: only where something is set at the field's own level. */
export function provenanceResets(provenance: PropFieldProvenance | undefined): boolean {
  return provenance === undefined || provenance.tone === 'noted';
}

export type PropFieldExtras = (name: string) => PropFieldExtra | undefined;

/**
 * Whether code is one call that may hand a text on (`bild("hero", txt("alt.hero"))`). A list or an object draws its
 * own rows, and joined strings (`txt("a") + "!"`) and comparisons (`kind(x) === "a"`) are no one text: neither shows a text beside its code.
 */
export function handsTextOn(code: string): boolean {
  const text = code.trim();
  return /^[A-Za-z_$][\w$.]*\s*\(/.test(text) && text.endsWith(')') && !/\)\s*[-+*/%?|&=<>!]/.test(text);
}

/** The translation calls of the prop whose list or object is being drawn: what its items' fields and rows read. */
export const PropFieldTranslationsContext = createContext<PropFieldTranslations | undefined>(undefined);

export const PropFieldExtrasContext = createContext<PropFieldExtras | undefined>(undefined);

export function usePropFieldExtra(name: string): PropFieldExtra | undefined {
  return useContext(PropFieldExtrasContext)?.(name);
}
