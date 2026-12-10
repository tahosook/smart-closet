import { smokeMultiply } from './smoke-b';

export function runSmokeCalculation(input: number): number {
  return smokeMultiply(input, 3) + 1;
}
