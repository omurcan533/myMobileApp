import React, { memo, useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { alpha, colors } from '../lib/theme';
import { pongDisplayPosition, type PongOrientation } from '../lib/pongPresentation';
import { serverNow } from '../lib/serverTime';
import { appendSnapshot, clamp, controlAcknowledged, paddleTarget, sampleTimeline, stepLocalPaddle } from '../lib/pongTimeline';
import type { PongFrameState, PongSnapshot } from '../lib/pongTimeline';
export type { PongFrameState } from '../lib/pongTimeline';

type Props = { orientation?:PongOrientation; renderDelayMs?:number; now?:()=>number; onPresentedScore?:(a:number,b:number)=>void; state:PongFrameState|null; width:number; height:number; playing:boolean; waitingForStart?:boolean; mySide:'A'|'B'|null; allowedDirections:number[]; held:{up:boolean;down:boolean} };

export const PongArena=memo(function PongArena({state,width,height,orientation='classic',playing,waitingForStart=false,mySide,allowedDirections,held,renderDelayMs,now=serverNow,onPresentedScore}:Props){
 const rotated=orientation==='rotated';
 const paddleHeight=(rotated?width:height)*0.2;
 const ballX=useRef(new Animated.Value(width/2-6)).current;
 const ballY=useRef(new Animated.Value(height/2-6)).current;
 const leftY=useRef(new Animated.Value(height/2-paddleHeight/2)).current;
 const rightY=useRef(new Animated.Value(height/2-paddleHeight/2)).current;
 const history=useRef<PongSnapshot[]>([]);
 const paddles=useRef({A:0.5,B:0.5});
 const fence=useRef({up:-Infinity,down:-Infinity});
 const params=useRef({playing,waitingForStart,mySide,allowedDirections,held});
 useEffect(()=>{
  const prior=params.current.held;
  const latest=history.current[history.current.length-1]?.state;
  for(const direction of ['up','down'] as const){
   if(prior[direction]===held[direction]||!mySide)continue;
   const key=`hold${mySide}${direction==='up'?'Up':'Down'}At` as 'holdAUpAt'|'holdADownAt'|'holdBUpAt'|'holdBDownAt';
   const at=Date.parse(latest?.[key]??'');
   fence.current[direction]=Number.isFinite(at)?at:0;
  }
  params.current={playing,waitingForStart,mySide,allowedDirections,held};
 },[playing,waitingForStart,mySide,allowedDirections,held]);
 useEffect(()=>{
  if(!state)return;
  const next=appendSnapshot(history.current,state);
  if(next===history.current)return;
  if(!history.current.length)paddles.current={A:state.ay,B:state.by};
  history.current=next;
 },[state]);
 useEffect(()=>{
  let frame=0,last=performance.now();
  let lastScoreA:number|undefined,lastScoreB:number|undefined;
  const draw=()=>{
   const clock=performance.now();
   const dt=clamp((clock-last)/1000,0,0.05);
   last=clock;
   const cfg=params.current;
   const latest=history.current[history.current.length-1];
   const matchNow=now();
   const sampled=cfg.playing?sampleTimeline(history.current,matchNow,renderDelayMs):latest?.state;
   if(sampled&&latest){
    if(sampled.scoreA!==lastScoreA||sampled.scoreB!==lastScoreB){
     lastScoreA=sampled.scoreA;
     lastScoreB=sampled.scoreB;
     onPresentedScore?.(lastScoreA,lastScoreB);
    }
    for(const side of ['A','B'] as const){
     const local=cfg.playing&&cfg.mySide===side;
     const heldOnServer=(direction:'Up'|'Down')=>{
      const key=`hold${side}${direction}` as 'holdAUp'|'holdADown'|'holdBUp'|'holdBDown';
      return latest.state[key]===true&&matchNow-Date.parse(latest.state[`${key}At`]??'')<2500;
     };
     const serverUp=heldOnServer('Up'),serverDown=heldOnServer('Down');
     // In duo mode, the teammate still controls the other direction.
     const up=local&&(cfg.allowedDirections.includes(-1)?cfg.held.up:serverUp);
     const down=local&&(cfg.allowedDirections.includes(1)?cfg.held.down:serverDown);
     const acknowledged=controlAcknowledged(latest.state,side,cfg.held,cfg.allowedDirections,fence.current);
     const target=local?paddleTarget(latest.state,side,matchNow):(side==='A'?sampled.ay:sampled.by);
     const prior=paddles.current[side];
     paddles.current[side]=local?stepLocalPaddle(prior,dt,up,down,target,acknowledged):target;
    }
    // Frames can arrive between the last countdown render and its boundary.
    // Keep the serve visibly centered until the countdown has disappeared.
    const position=pongDisplayPosition(cfg.waitingForStart?0.5:sampled.x,cfg.waitingForStart?0.5:sampled.y,orientation);
    ballX.setValue(position.x*width-6);ballY.setValue(position.y*height-6);
    leftY.setValue(paddles.current.A*(rotated?width:height)-paddleHeight/2);
    rightY.setValue(paddles.current.B*(rotated?width:height)-paddleHeight/2);
   }
   frame=requestAnimationFrame(draw);
  };
  frame=requestAnimationFrame(draw);
  return ()=>cancelAnimationFrame(frame);
 },[width,height,orientation,rotated,paddleHeight,ballX,ballY,leftY,rightY,renderDelayMs,now,onPresentedScore]);
 if(!state)return null;
 return <View style={[styles.board,{width,height}]}>
  <View style={[styles.midline,rotated?{top:height/2,left:0,right:0,borderTopWidth:2}:{left:width/2,top:0,bottom:0,borderLeftWidth:2}]} />
  <View style={[styles.circle,{left:width/2-25,top:height/2-25}]} />
  {mySide && <View pointerEvents="none" style={[
    styles.controlledEdge,
    {backgroundColor:alpha(mySide==='A'?colors.teamA:colors.teamB,0.18)},
    rotated?(mySide==='A'?{left:0,right:0,height:26,top:0}:{left:0,right:0,height:26,bottom:0}):mySide==='A'?{left:0,top:0,bottom:0,width:26}:{right:0,top:0,bottom:0,width:26},
  ]} />}
  <Animated.View style={[styles.paddle,{backgroundColor:colors.teamA},rotated?{top:8,left:0,width:paddleHeight,height:10,transform:[{translateX:leftY}]}:{left:8,top:0,width:10,height:paddleHeight,transform:[{translateY:leftY}]},mySide==='A'&&styles.controlledPaddle]} />
  <Animated.View style={[styles.paddle,{backgroundColor:colors.teamB},rotated?{bottom:8,left:0,width:paddleHeight,height:10,transform:[{translateX:rightY}]}:{right:8,top:0,width:10,height:paddleHeight,transform:[{translateY:rightY}]},mySide==='B'&&styles.controlledPaddle]} />
  <Animated.View style={[styles.ball,{transform:[{translateX:ballX},{translateY:ballY}]}]} />
 </View>;
});
const styles=StyleSheet.create({
 board:{alignSelf:'center',backgroundColor:'#07172C',borderWidth:2,borderColor:'#607793',borderRadius:14,overflow:'hidden'},
 midline:{position:'absolute',borderStyle:'dashed',borderColor:alpha('#FFFFFF',0.28)},
 circle:{position:'absolute',width:50,height:50,borderWidth:1,borderColor:alpha('#FFFFFF',0.16),borderRadius:25},
 controlledEdge:{position:'absolute'},
 controlledPaddle:{borderWidth:2,borderColor:'#FFFFFF'},
 paddle:{position:'absolute',borderRadius:6},
 ball:{position:'absolute',top:0,left:0,width:12,height:12,borderRadius:6,backgroundColor:'#FFFFFF'}
});
