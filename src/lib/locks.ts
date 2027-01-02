import fs from 'node:fs';
import path from 'node:path';
import type { Lock } from '@/engine/locks';

export const LOCKS_PATH = path.join(process.cwd(), 'data', 'locks.json');

export const readLocks = (): Lock[] =>
  fs.existsSync(LOCKS_PATH) ? (JSON.parse(fs.readFileSync(LOCKS_PATH, 'utf-8')) as Lock[]) : [];

let locks: Lock[] | null = null;
export const getLocks = () => (locks ??= readLocks());
