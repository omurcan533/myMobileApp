export type PongTiming = {matchId:string;startsAt:string;endsAt:string};

/** Only accept timing for this socket's match, with a valid positive duration. */
export function readPongTiming(message:unknown,matchId:string):PongTiming|null {
  if(!message||typeof message!=='object')return null;
  const value=message as Partial<PongTiming>;
  if(value.matchId!==matchId||typeof value.startsAt!=='string'||typeof value.endsAt!=='string')return null;
  const start=Date.parse(value.startsAt),end=Date.parse(value.endsAt);
  return Number.isFinite(start)&&Number.isFinite(end)&&end>start
    ? {matchId,startsAt:value.startsAt,endsAt:value.endsAt}:null;
}

export function pongHealthUrl(endpoint:string):string {
  const url=new URL(endpoint);
  url.protocol=url.protocol==='wss:'?'https:':'http:';
  url.pathname='/health';url.search='';url.hash='';
  return url.href;
}
