/* Small helpers used throughout. */

export const round2 = (n: number): number => Math.round(n * 100) / 100;
export const fmtFt = (n: number): string => `${round2(n)} ft`;
export const fmtArea = (n: number): string => `${Math.round(n).toLocaleString('en-US')} sq ft`;
export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
