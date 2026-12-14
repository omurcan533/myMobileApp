import {AppState} from 'react-native';
import {createAudioPlayer,setAudioModeAsync,type AudioPlayer} from 'expo-audio';

// Rendered from our existing synthesizer; no network, microphone or recording.
const sources={
 pop:require('../assets/audio/pop.wav'),click:require('../assets/audio/click.wav'),
 correct:require('../assets/audio/correct.wav'),wrong:require('../assets/audio/wrong.wav'),
 tick:require('../assets/audio/tick.wav'),vote:require('../assets/audio/vote.wav'),
 horn:require('../assets/audio/horn.wav'),boing:require('../assets/audio/boing.wav'),
 whistle:require('../assets/audio/whistle.wav'),cheer:require('../assets/audio/cheer.wav'),
 laugh:require('../assets/audio/laugh.wav'),teamLaunch:require('../assets/audio/teamLaunch.wav'),
 teamLanding:require('../assets/audio/teamLanding.wav'),diceRoll:require('../assets/audio/diceRoll.wav'),
 diceStop:require('../assets/audio/diceStop.wav'),tiebreak:require('../assets/audio/tiebreak.wav'),
 timeUp:require('../assets/audio/timeUp.wav'),victory:require('../assets/audio/victory.wav'),
 defeat:require('../assets/audio/defeat.wav'),suspense:require('../assets/audio/suspense.wav'),
 drumRoll:require('../assets/audio/drumRoll.wav'),piecePlace:require('../assets/audio/piecePlace.wav'),
 pieceComplete:require('../assets/audio/pieceComplete.wav'),
 countdown1:require('../assets/audio/countdown1.wav'),countdown2:require('../assets/audio/countdown2.wav'),
 countdown3:require('../assets/audio/countdown3.wav'),countdown4:require('../assets/audio/countdown4.wav'),
 countdown5:require('../assets/audio/countdown5.wav'),
};
type Effect=keyof typeof sources;
class NativeSoundEngine{
 private enabled=true;
 private epoch=0;
 private mode:Promise<void>|null=null;
 private players=new Map<Effect,AudioPlayer>();
 private seeking=new Set<Effect>();
 private replayPending=new Set<Effect>();
 constructor(){
  // Singleton lives for the app lifetime; native players are released on background.
  AppState.addEventListener('change',state=>{if(state!=='active')this.release();});
 }
 private release(){
  this.epoch++;
  for(const player of this.players.values()){try{player.pause();player.remove();}catch{/* Cosmetic audio cannot break gameplay. */}}
  this.players.clear();this.seeking.clear();this.replayPending.clear();
 }
 setEnabled(value:boolean){this.enabled=value;if(!value)this.release();}
 isEnabled(){return this.enabled;}
 private play(name:Effect){
  if(!this.enabled||(AppState.currentState!==null&&AppState.currentState!=='active'))return;
  const epoch=this.epoch,at=Date.now();
  void (async()=>{
   try{
    this.mode??=setAudioModeAsync({allowsRecording:false,playsInSilentMode:false,shouldPlayInBackground:false,interruptionMode:'mixWithOthers'}).catch(error=>{this.mode=null;throw error;});
    await this.mode;
    if(!this.enabled||epoch!==this.epoch||Date.now()-at>500)return;
    // Retain a subsequent tap while the same audio player is seeking.
    if(this.seeking.has(name)){this.replayPending.add(name);return;}
    let player=this.players.get(name);
    if(!player){player=createAudioPlayer(sources[name]);this.players.set(name,player);}
    this.seeking.add(name);
    try{await player.seekTo(0);if(this.enabled&&epoch===this.epoch&&Date.now()-at<=500)player.play();}
    finally{if(epoch===this.epoch){this.seeking.delete(name);if(this.replayPending.delete(name))this.play(name);}}
   }catch{/* Missing/interrupted audio must never interrupt a round. */}
  })();
 }
 pop(){this.play('pop');} click(){this.play('click');}
 correct(){this.play('correct');} wrong(){this.play('wrong');}
 tick(){this.play('tick');} vote(){this.play('vote');}
 horn(){this.play('horn');} boing(){this.play('boing');}
 whistle(){this.play('whistle');} cheer(){this.play('cheer');}
 laugh(){this.play('laugh');} teamLaunch(){this.play('teamLaunch');}
 teamLanding(){this.play('teamLanding');} diceRoll(){this.play('diceRoll');}
 diceStop(){this.play('diceStop');} tiebreak(){this.play('tiebreak');}
 timeUp(){this.play('timeUp');} victory(){this.play('victory');}
 defeat(){this.play('defeat');} suspense(){this.play('suspense');}
 drumRoll(){this.play('drumRoll');} piecePlace(){this.play('piecePlace');}
 pieceComplete(){this.play('pieceComplete');}
 countdown(seconds:number){if(Number.isInteger(seconds)&&seconds>=1&&seconds<=5)this.play(`countdown${seconds}` as Effect);}
 playByName(name:string){if(Object.prototype.hasOwnProperty.call(sources,name))this.play(name as Effect);}
}
export const soundFx=new NativeSoundEngine();
