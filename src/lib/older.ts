import fs from 'node:fs';
import path from 'node:path';
import type { OlderCall, OlderPost } from '@/engine/older';

const dir = path.join(process.cwd(), 'data');
/** Read by a person. The engine never writes to it. */
export const OLDER_POSTS_PATH = path.join(dir, 'older-posts.json');
export const OLDER_PATH = path.join(dir, 'older.json');

const read = <T>(file: string): T[] => (fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as T[]) : []);

export const readOlderPosts = () => read<OlderPost>(OLDER_POSTS_PATH);

let older: OlderCall[] | null = null;
export const getOlder = () => (older ??= read<OlderCall>(OLDER_PATH));
