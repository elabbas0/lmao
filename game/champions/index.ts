import { iola } from './iola';
import { nerrin } from './nerrin';
import { odrun } from './odrun';
import { sefa } from './sefa';
import type { ChampionDef } from './types';
import { wick } from './wick';

/** Order here is the order on the champion select screen. */
export const CHAMPION_LIST: ChampionDef[] = [odrun, sefa, wick, nerrin, iola];
export const CHAMPIONS: Record<string, ChampionDef> = Object.fromEntries(CHAMPION_LIST.map((c) => [c.id, c]));
export const isChampion = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(CHAMPIONS, id);
