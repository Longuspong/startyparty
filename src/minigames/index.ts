import { archery } from './archery';
import { catcher } from './catcher';
import { climb } from './climb';
import { crank } from './crank';
import { cross } from './cross';
import { frost } from './frost';
import { golf } from './golf';
import { ice } from './ice';
import { reaction } from './reaction';
import { scratch } from './scratch';
import { simon } from './simon';
import { stopwatch } from './stopwatch';
import { tower } from './tower';
import { tug } from './tug';
import type { MgStart } from './types';

export const MG_UI: Record<string, MgStart> = { reaction, catcher, tug, simon, tower, stopwatch, ice, frost, scratch, archery, crank, cross, climb, golf };
