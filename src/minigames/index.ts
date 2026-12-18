import { catcher } from './catcher';
import { reaction } from './reaction';
import { simon } from './simon';
import { stopwatch } from './stopwatch';
import { tower } from './tower';
import { tug } from './tug';
import type { MgStart } from './types';

export const MG_UI: Record<string, MgStart> = { reaction, catcher, tug, simon, tower, stopwatch };
