import {spawn} from 'node:child_process';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
export async function launch(port){
 const prof=fs.mkdtempSync(path.join(os.tmpdir(),'sct-cdp-'));
 const ch=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-first-run','--hide-scrollbars',`--user-data-dir=${prof}`,`--remote-debugging-port=${port}`,'about:blank'],{stdio:'ignore'});
 let v;for(let i=0;i<60;i++){try{v=await(await fetch(`http://127.0.0.1:${port}/json/version`)).json();break}catch{await new Promise(r=>setTimeout(r,200))}}
 const ws=new WebSocket(v.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 let id=0;const p=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(p.has(m.id)){const[a,b]=p.get(m.id);p.delete(m.id);m.error?b(new Error(JSON.stringify(m.error))):a(m.result)}};
 const send=(method,params={},sessionId)=>new Promise((a,b)=>{p.set(++id,[a,b]);ws.send(JSON.stringify({id,method,params,sessionId}))});
 const close=async()=>{try{await send('Browser.close')}catch{}setTimeout(()=>{try{fs.rmSync(prof,{recursive:true,force:true})}catch{}},1500)};
 return{send,close}}
export async function page(b,{w,h,mobile=false,scale=2,dark=false,isolated=true}){
 const ctx=isolated?(await b.send('Target.createBrowserContext')).browserContextId:undefined;
 const {targetId}=await b.send('Target.createTarget',{url:'about:blank',browserContextId:ctx});
 const {sessionId:s}=await b.send('Target.attachToTarget',{targetId,flatten:true});
 const S=(m,q)=>b.send(m,q,s);
 await S('Page.enable');await S('Runtime.enable');
 await S('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:scale,mobile});
 if(mobile)await S('Emulation.setTouchEmulationEnabled',{enabled:true});
 await S('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:dark?'dark':'light'}]});
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const ev=async x=>{const r=await S('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description);return r.result.value};
 return{S,ev,wait,go:async u=>{await S('Page.navigate',{url:u});await wait(1200)},
 shot:async(f,full)=>{const o={format:'png'};if(full){const m=await S('Page.getLayoutMetrics');o.captureBeyondViewport=true;o.clip={x:0,y:0,width:w,height:m.cssContentSize.height,scale:1}}const r=await S('Page.captureScreenshot',o);fs.writeFileSync(f,Buffer.from(r.data,'base64'))},
 close:()=>b.send('Target.closeTarget',{targetId})}}
