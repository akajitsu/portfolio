/**
 * The world's shared clock, in seconds. Every shader references this same
 * uniform object, so one update per frame (in <WorldClock />) animates them
 * all. JS-driven motion reads `worldTime.value` too, so reduced-motion (which
 * slows this clock) calms the whole universe consistently.
 */
export const worldTime = { value: 0 };
