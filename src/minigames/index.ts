import { catcher } from './catcher';
import { climb } from './climb';
import { crank } from './crank';
import { cross } from './cross';
import { frost } from './frost';
import { golf } from './golf';
import { hockey } from './hockey';
import { ice } from './ice';
import { reaction } from './reaction';
import { row } from './row';
import { rps } from './rps';
import { scratch } from './scratch';
import { simon } from './simon';
import { stopwatch } from './stopwatch';
import { tower } from './tower';
import { tug } from './tug';
import type { MgStart } from './types';

export const MG_UI: Record<string, MgStart> = { reaction, catcher, tug, simon, tower, stopwatch, ice, frost, scratch, crank, cross, climb, golf, rps, hockey, row };
