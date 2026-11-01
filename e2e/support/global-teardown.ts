import { stopAll } from './stack';

export default async function globalTeardown(): Promise<void> {
  stopAll();
}
