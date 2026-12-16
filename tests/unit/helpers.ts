import type { Door, Layout, Room, RoomType, Validation } from '../../src/model/types';
import { validateLayout } from '../../src/rules/validate-layout';

export const room = (name: string, type: RoomType, x_ft: number, y_ft: number, width_ft: number, length_ft: number, door: Door | null = null): Room =>
  ({ name, type, x_ft, y_ft, width_ft, length_ft, door });

export const layout = (width_ft: number, length_ft: number, rooms: Room[]): Layout => ({ plot: { width_ft, length_ft }, rooms, notes: '' });

export function check(raw: unknown, width: number, length: number): Extract<Validation, { renderable: true }> {
  const result = validateLayout(raw, { width, length });
  if (!result.renderable) throw new Error(`not renderable: ${result.errors.join('; ')}`);
  return result;
}
