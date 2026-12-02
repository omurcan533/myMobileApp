import type { MinigameEntry } from './types';

export function mathGuessSeconds(entry:MinigameEntry|undefined,startsAt:string|null):number|null{
 if(!entry||entry.guess_num==null)return null;
 if(typeof entry.reaction_ms==='number'&&Number.isFinite(entry.reaction_ms)&&entry.reaction_ms>=0)return entry.reaction_ms/1000;
 const start=startsAt?Date.parse(startsAt):NaN;
 const submitted=entry.created_at?Date.parse(entry.created_at):NaN;
 return Number.isFinite(start)&&Number.isFinite(submitted)&&submitted>=start?(submitted-start)/1000:null;
}
