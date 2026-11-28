import test from 'node:test';
import assert from 'node:assert/strict';
import {pongDirections,pongDisplayPosition,readPongControls} from '../lib/pongPresentation.ts';
test('rotated Pong keeps A at the top and B at the bottom; negative controls move left',()=>{
 assert.deepEqual(pongDisplayPosition(0,0.7,'rotated'),{x:0.7,y:0});
 assert.deepEqual(pongDisplayPosition(1,0.3,'rotated'),{x:0.3,y:1});
 assert.ok(pongDisplayPosition(0.5,0.2,'rotated').x<pongDisplayPosition(0.5,0.8,'rotated').x);
 assert.deepEqual(pongDisplayPosition(0.2,0.8,'classic'),{x:0.2,y:0.8});
});
test('stacking and swapping controls changes presentation without changing a player’s allowed directions',()=>{
 assert.deepEqual(pongDirections([-1,1],{layout:'column',swapped:true}),[1,-1]);
 assert.deepEqual(pongDirections([-1],{layout:'row',swapped:true}),[-1]);
 assert.deepEqual(readPongControls('{"layout":"column","swapped":true}'),{layout:'column',swapped:true});
 assert.deepEqual(readPongControls('bad data'),{layout:'row',swapped:false});
 assert.deepEqual(readPongControls('{"layout":"diagonal","swapped":"yes"}'),{layout:'row',swapped:false});
});
