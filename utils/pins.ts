/**
 * The messages between the content script (which knows the picks) and the page-world script
 * (which can reach Airbnb's Google map). They talk through events on `document`, with JSON strings
 * as the payload, because the two scripts live in different JavaScript worlds.
 */

export interface PinData {
  id: string;
  lat: number;
  lng: number;
  /** The short price shown in the pin, e.g. "$2,822". */
  label: string;
  /** Accessible name, e.g. "Loft in Hudson, $2,822". */
  title: string;
  /** Absolute link to the listing. */
  href: string;
}

export interface PinsMessage {
  pins: PinData[];
  /** The listing whose card is hovered or focused, "" for none. */
  active: string;
}

export const PIN_EVENTS = {
  /** content → page: the full list of pins to show (detail: JSON of PinsMessage). */
  pins: 'airbnb-hunter:pins',
  /** content → page: which pin is active (detail: listing id, "" for none). */
  active: 'airbnb-hunter:active',
  /** content → page: which pin has its preview open (detail: listing id, "" for none). */
  selected: 'airbnb-hunter:selected',
  /** page → content: a pin was clicked (detail: JSON of PinClick). */
  click: 'airbnb-hunter:click',
  /** page → content: the page script is listening; send the pins again. */
  ready: 'airbnb-hunter:ready',
} as const;

export interface PinClick {
  id: string;
  /** Where the pin is on screen (viewport coordinates of its center), to center the preview on it. */
  x: number;
  y: number;
}

/** Marks the pins we add, so nothing mistakes them for Airbnb's own. */
export const PIN_ATTR = 'data-hunter-pin';
