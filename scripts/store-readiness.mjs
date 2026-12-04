// Source preparation checks only. Passing does not mean an app is signed or approved.
import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=path=>readFileSync(resolve(root,path),'utf8');
const json=path=>JSON.parse(read(path));
const app=json('app.json').expo,eas=json('eas.json'),metadata=json('release/store-metadata.json');
const errors=[];
const check=(condition,message)=>{if(!condition)errors.push(message);};
const length=value=>Array.from(value??'').length;
for(const [locale,copy] of Object.entries(metadata.locales)){
 for(const [field,max] of Object.entries({name:30,subtitle:30,shortDescription:80,promotionalText:170,keywords:100,description:4000})){
  check(typeof copy[field]==='string'&&length(copy[field])>0&&length(copy[field])<=max,`${locale}: ${field} must contain 1–${max} characters`);
 }
}
check(metadata.version===app.version,'Store metadata and app versions must match');
check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(metadata.supportEmail),'A valid support email is required');
for(const [field,file] of Object.entries({supportUrl:'support.html',privacyPolicyUrl:'privacy.html',accountDeletionUrl:'delete-account.html'})){
 let url;try{url=new URL(metadata[field]);}catch{/* Report below without printing configuration. */}
 check(url?.protocol==='https:'&&url.pathname.endsWith('/'+file),`${field} must be an HTTPS URL for ${file}`);
 check(existsSync(resolve(root,'public',file)),`Missing public/${file}`);
}
const require=createRequire(import.meta.url);
const imageRequire=createRequire(require.resolve('@expo/image-utils'));
const {PNG}=imageRequire('pngjs');
for(const [file,size,opaque] of [[app.icon,1024,true],[app.android.adaptiveIcon.foregroundImage,1024,false],[app.android.adaptiveIcon.monochromeImage,1024,false]]){
 try{
  const png=PNG.sync.read(readFileSync(resolve(root,file)));
  check(png.width===size&&png.height===size,`${file}: expected ${size}×${size}`);
  if(opaque)check(png.data.every((value,index)=>index%4!==3||value===255),`${file}: iOS icon must be opaque`);
 }catch{errors.push(`${file}: PNG could not be decoded`);}
}
check(typeof app.ios.bundleIdentifier==='string'&&/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+){2,}$/.test(app.ios.bundleIdentifier),'A valid iOS bundle identifier is required');
check(app.ios.bundleIdentifier===app.android.package,'Current cross-platform app IDs must match');
check(eas.build.production.distribution==='store'&&eas.build.production.autoIncrement===true,'Production must use store distribution and automatic build numbers');
check(eas.build.production.environment==='production','Production environment must be explicit');
check(!eas.build.production.developmentClient&&!eas.build.production.ios?.simulator,'Production cannot be a dev-client or simulator build');
check(eas.build.simulator.ios.simulator===true,'Simulator must have its own build profile');
if(process.argv.includes('--native')){
 if(existsSync(resolve(root,'.env')))process.loadEnvFile(resolve(root,'.env'));
 let url;try{url=new URL(process.env.EXPO_PUBLIC_SUPABASE_URL);}catch{/* Never log URL or key values. */}
 check(url?.protocol==='https:'&&!/example|localhost|your-project/i.test(url.hostname),'Native builds require a real HTTPS backend URL');
 const key=process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY??'';
 let publicKey=key.startsWith('sb_publishable_')&&key.length>25;
 if(key.split('.').length===3){try{publicKey=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString()).role==='anon';}catch{publicKey=false;}}
 check(publicKey,'Native builds require a publishable/anon client key, never a server key');
 if(process.env.EXPO_PUBLIC_PONG_SERVER_URL){let pong;try{pong=new URL(process.env.EXPO_PUBLIC_PONG_SERVER_URL);}catch{/* Report below. */}check(pong?.protocol==='wss:'&&pong.pathname.endsWith('/pong'),'Configured native Pong service must use WSS and end in /pong');}
 if(process.env.EAS_BUILD_PROFILE==='production')check(process.env.EXPO_PUBLIC_PONG_DIAGNOSTICS!=='true','Production builds must disable Pong diagnostics');
}
if(process.argv.includes('--online')){
 for(const field of ['supportUrl','privacyPolicyUrl','accountDeletionUrl']){
  try{const response=await fetch(metadata[field],{signal:AbortSignal.timeout(15000)});check(response.ok,`${field}: HTTP ${response.status}`);}catch{errors.push(`${field}: could not be reached`);}
 }
}
if(errors.length){for(const error of errors)console.error('FAIL '+error);process.exitCode=1;}
else console.log('PASS store source preparation'+(process.argv.includes('--native')?' and native environment':'')+(process.argv.includes('--online')?' and public links':''));
console.log('Pending manual gates: publishing account, signing, App Privacy/age-rating answers, moderation ownership, native device QA and native screenshots.');
