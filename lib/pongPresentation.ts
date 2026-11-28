export type PongOrientation = 'classic' | 'rotated';
export type PongControls = { layout: 'row' | 'column'; swapped: boolean };
export const defaultPongControls: PongControls = { layout: 'row', swapped: false };
export function readPongControls(value: string | null): PongControls {
  try {
    const saved = JSON.parse(value ?? 'null');
    return { layout: saved?.layout === 'column' ? 'column' : 'row', swapped: saved?.swapped === true };
  } catch { return defaultPongControls; }
}
/** Transpose the same normalized simulation: A is top and B is bottom. */
export function pongDisplayPosition(x: number, y: number, orientation: PongOrientation) {
  return orientation === 'rotated' ? { x: y, y: x } : { x, y };
}
export function pongDirections(directions: number[], controls: PongControls) {
  return controls.swapped ? [...directions].reverse() : directions;
}
