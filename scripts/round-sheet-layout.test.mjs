import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as timeline from '../lib/pongTimeline.ts';
import * as presentation from '../lib/pongPresentation.ts';
const flatten=style=>Array.isArray(style)?Object.assign({},...style.map(flatten)):style??{};
const nodes=tree=>tree==null||typeof tree!=='object'?[]:Array.isArray(tree)?tree.flatMap(nodes):[tree,...nodes(tree.props?.children)];
const text=tree=>tree==null||typeof tree==='boolean'?'':Array.isArray(tree)?tree.map(text).join(' '):typeof tree==='object'?text(tree.props?.children):String(tree);
function mount(file,exportName,initial){
 const frames=new Map();let frameId=0;
 const slots=[],effects=[];let index=0,props=initial;
 const equal=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
 const react={__esModule:true,memo:fn=>fn,useState(init){const i=index++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v];},
  useRef(init){const i=index++;return slots[i]??={current:init};},useMemo(fn,deps){const i=index++;if(!slots[i]||!equal(slots[i].deps,deps))slots[i]={deps,value:fn()};return slots[i].value;},
  useEffect(fn,deps){const i=index++;if(!slots[i]||!equal(slots[i],deps)){slots[i]=deps;effects.push(fn);}},
 };react.default=react;
 class Value{constructor(value){this.value=value;}setValue(value){this.value=value;}stopAnimation(){}}
 const Animated={Value,View:'AnimatedView',Text:'AnimatedText',createAnimatedComponent:type=>'Animated'+type,spring:(value,{toValue})=>({start(){value.setValue(toValue);}})};
 const theme={colors:new Proxy({teamA:'#FFCD8A',teamB:'#BAB4FC',text:'#FFFFFF',bg:'#0C1522'},{get:(o,k)=>o[k]??'#152233'}),radius:{xl:24},gradients:new Proxy({},{get:()=>['#FFFFFF','#FFFFFF']}),teamColor:side=>side==='A'?'#FFCD8A':'#BAB4FC',teamName:side=>'Takım '+side,alpha:color=>color+'22'};
 const modules={
  react,'react/jsx-runtime':{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})},
  'react-native':{Animated,PanResponder:{create:handlers=>({panHandlers:handlers})},Platform:{OS:'ios'},Pressable:'Pressable',View:'View',ScrollView:'ScrollView',Modal:'Modal',KeyboardAvoidingView:'KeyboardAvoidingView',StyleSheet:{create:v=>v,flatten,absoluteFill:{position:'absolute',top:0,left:0,bottom:0,right:0}}},
  'expo-linear-gradient':{LinearGradient:'Gradient'},'expo-blur':{BlurView:'Blur'},'@expo/vector-icons':{Ionicons:'Icon',MaterialCommunityIcons:'Icon'},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},
  '../lib/i18n':{translate:v=>v,format:(s,...values)=>s.replace(/\{(\d+)\}/g,(_,i)=>values[i])},
  './ScreenBackdrop':{ScreenBackdrop:'ScreenBackdrop'},'../lib/roomSafetyContext':{useRoomSafety:()=>null},'../lib/theme':theme,'../lib/soundEffects':{},'../lib/haptics':{},'../lib/serverTime':{serverNow:()=>1000},
  '../lib/pongTimeline':timeline,'../lib/pongPresentation':presentation,'../lib/minigameVariant':{minigameVariant:()=> 'pong'},
  './ui':{Text:'Text',Muted:'Muted',Title:'Title',Btn:'Btn',Card:'Card'},
 };
 const exports={};const source=ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext(source,{exports,performance:{now:()=>1000},requestAnimationFrame:fn=>{const id=++frameId;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),require:name=>{assert.ok(name in modules,name);return modules[name];}});
 const expand=tree=>tree==null||typeof tree!=='object'?tree:Array.isArray(tree)?tree.map(expand):typeof tree.type==='function'?expand(tree.type(tree.props)):{...tree,props:{...tree.props,children:expand(tree.props?.children)}};
 return {draw(){const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn());},render(next=props){props=next;index=0;const result=expand(exports[exportName](props));for(const effect of effects.splice(0))effect();return result;}};
}

test('a rotated Pong court anchors paddles to opposite ends with no inherited top offset',()=>{
 const state={x:0.5,y:0.5,vx:0.46,vy:0.23,ay:0.5,by:0.5,scoreA:0,scoreB:0,tick:new Date(1000).toISOString()};
 const h=mount('../components/PongArena.tsx','PongArena',{state,width:240,height:300,orientation:'rotated',playing:false,mySide:'B',allowedDirections:[-1,1],held:{up:false,down:false}});
 const views=nodes(h.render()).filter(n=>n.type==='AnimatedView');
 const top=flatten(views.find(n=>flatten(n.props.style).backgroundColor==='#FFCD8A').props.style);
 const bottom=flatten(views.find(n=>flatten(n.props.style).backgroundColor==='#BAB4FC').props.style);
 assert.equal(top.top,8);assert.equal(top.bottom,undefined);assert.equal(top.height,10);
 assert.equal(bottom.bottom,8);assert.equal(bottom.top,undefined);assert.equal(bottom.height,10);
});

test('moving server frames cannot move the ball under the last countdown number in either orientation',()=>{
 for(const orientation of ['classic','rotated']){
  const state={x:0.84,y:0.24,vx:0.46,vy:0.23,ay:0.5,by:0.5,scoreA:0,scoreB:0,tick:new Date(1000).toISOString()};
  const props={state,width:240,height:300,orientation,playing:false,waitingForStart:true,mySide:'B',allowedDirections:[-1,1],held:{up:false,down:false}};
  const h=mount('../components/PongArena.tsx','PongArena',props);
  const tree=h.render();
  const ball=nodes(tree).find(n=>n.type==='AnimatedView'&&flatten(n.props.style).backgroundColor==='#FFFFFF');
  const position=()=>Array.from(flatten(ball.props.style).transform,item=>Object.values(item)[0].value);
  h.draw();assert.deepEqual(position(),[114,144]);
  h.render({...props,state:{...state,x:0.9,tick:new Date(1001).toISOString()}});
  h.draw();assert.deepEqual(position(),[114,144],'new frames stay centered until number is removed');
  h.render({...props,playing:true,waitingForStart:false});h.draw();
  assert.notDeepEqual(position(),[114,144],'ball moves as soon as the countdown is removed');
  h.render({...props,waitingForStart:false});h.draw();
  assert.notDeepEqual(position(),[114,144],'pause and final snapshots are not reset to the center');
 }
});

test('practice arrows use equal icon boxes and equally sized buttons',()=>{
 const h=mount('../components/GamePractice.tsx','GamePractice',{kind:'pong'});
 nodes(h.render()).find(n=>n.type==='Pressable').props.onPress();
 const tree=h.render();const icons=nodes(tree).filter(n=>n.type==='Icon'&&['arrow-up','arrow-down'].includes(n.props.name));
 assert.deepEqual(icons.map(n=>n.props.name),['arrow-up','arrow-down']);
 assert.equal(icons[0].props.size,24);assert.equal(icons[1].props.size,24);
 assert.deepEqual(flatten(icons[0].props.style),flatten(icons[1].props.style));
});

test('score cards keep A and B positions stable, identify my side and inset the score',()=>{
 const h=mount('../components/TeamScoreCards.tsx','TeamScoreCards',{mySide:'B',scores:{A:6,B:4},winner:'A'});
 const cards=nodes(h.render()).filter(n=>n.props?.testID?.startsWith('score-card'));
 assert.equal(cards[0].props.testID,'score-card-A');
 assert.equal(cards[1].props.testID,'score-card-B');
 assert.match(text(cards[0]),/Takım A.*Rakip takım.*6/);
 assert.match(text(cards[1]),/Takım B.*Senin takımın.*4/);
 const winnerIcons=nodes(cards[0]).filter(n=>n.type==='Icon'&&n.props.name==='crown');
 assert.equal(winnerIcons.length,1);
 const score=nodes(cards[0]).find(n=>n.props?.accessibilityLabel==='Toplam puan: 6');
 assert.ok(score);
 const group=nodes(cards[0]).find(n=>n.props?.children===score || (Array.isArray(n.props?.children)&&n.props.children.includes(score)));
 assert.equal(flatten(group.props.style).marginHorizontal,6);
 const draw=h.render({mySide:'A',scores:{A:2,B:2},winner:null});
 assert.equal(nodes(draw).filter(n=>n.type==='Icon'&&n.props.name==='crown').length,0);
});

test('a sheet follows a downward handle drag; short, upward and interrupted drags restore it',()=>{
 let closes=0;const h=mount('../components/ui.tsx','Sheet',{visible:true,onClose:()=>closes++,children:'content'});
 const tree=h.render();const handle=nodes(tree).find(n=>n.props?.testID==='sheet-drag-handle');
 assert.equal(handle.type,'View','capture the drag above Pressable instead of replacing its responder callbacks');
 const panel=nodes(tree).find(n=>n.type==='AnimatedView');const value=flatten(panel.props.style).transform[0].translateY;
 const g=(dy,vy=0,dx=0)=>({dy,vy,dx,numberActiveTouches:1});
 assert.equal(handle.props.onMoveShouldSetPanResponder(null,g(30,0,80)),false);
 assert.equal(handle.props.onMoveShouldSetPanResponder(null,g(30)),true);
 handle.props.onPanResponderMove(null,g(40));assert.equal(value.value,40);
 handle.props.onPanResponderRelease(null,g(40));assert.equal(closes,0);assert.equal(value.value,0);
 handle.props.onPanResponderMove(null,g(-20));assert.equal(value.value,0);
 handle.props.onPanResponderRelease(null,g(-20,2));assert.equal(closes,0);
 handle.props.onPanResponderMove(null,g(100));handle.props.onPanResponderTerminate();assert.equal(closes,0);assert.equal(value.value,0);
 handle.props.onPanResponderMove(null,g(100));handle.props.onPanResponderRelease(null,g(100));assert.equal(closes,1);
 handle.props.onPanResponderRelease(null,g(24,1));assert.equal(closes,2);
});

test('a sheet drag uses the latest close callback and still restores a panel whose caller declines closing',()=>{
 let old=0,current=0;const h=mount('../components/ui.tsx','Sheet',{visible:true,onClose:()=>old++,children:'content'});
 const first=h.render();const handle=nodes(first).find(n=>n.props?.testID==='sheet-drag-handle');
 handle.props.onPanResponderMove(null,{dy:100});
 const next=h.render({visible:true,onClose:()=>current++,children:'saving'});
 handle.props.onPanResponderRelease(null,{dy:100,vy:0});assert.equal(old,0);assert.equal(current,1);
 const panel=nodes(next).find(n=>n.type==='AnimatedView');assert.equal(flatten(panel.props.style).transform[0].translateY.value,0);
 const centered=h.render({visible:true,centered:true,onClose:()=>{},children:'dialog'});
 assert.equal(nodes(centered).some(n=>n.props?.testID==='sheet-drag-handle'),false);
});
