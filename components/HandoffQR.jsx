'use client';
import {useEffect,useRef,useState} from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
export function HandoffQR({code}){
 const [src,setSrc]=useState('');
 useEffect(()=>{let active=true;QRCode.toDataURL(code,{width:256,margin:4,errorCorrectionLevel:'M'}).then(x=>{if(active)setSrc(x)}).catch(()=>{});return()=>{active=false}},[code]);
 return src?<img className="handoff-qr" src={src} alt="Single-use handoff QR code. Only the invited buyer should scan."/>:<p>QR unavailable; use the code below.</p>;
}
export function HandoffScanner({onScan}){
 const [active,setActive]=useState(false),[error,setError]=useState('');
 const video=useRef(null);
 const stream=useRef(null),frame=useRef(null),generation=useRef(0);
 function stop(){
  generation.current++;
  if(frame.current!==null)cancelAnimationFrame(frame.current);
  stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;
  if(video.current)video.current.srcObject=null;
  setActive(false);
 }
 useEffect(()=>()=>{generation.current++;if(frame.current!==null)cancelAnimationFrame(frame.current);stream.current?.getTracks().forEach(t=>t.stop())},[]);
 async function start(){
  stop();setError('');
  const id=++generation.current;
  if(!navigator.mediaDevices?.getUserMedia){setError('Camera access requires a secure browser. Paste the handoff code instead.');return}
  setActive(true);
  try{
   const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   if(id!==generation.current){media.getTracks().forEach(t=>t.stop());return}
   stream.current=media;const v=video.current;v.srcObject=media;await v.play();
   const cvs=document.createElement('canvas'),ctx=cvs.getContext('2d',{willReadFrequently:true});
   const tick=()=>{
    if(id!==generation.current)return;
    if(v.readyState>=2&&v.videoWidth>0){
     const ratio=Math.min(1,600/v.videoWidth);cvs.width=Math.round(v.videoWidth*ratio);cvs.height=Math.round(v.videoHeight*ratio);
     ctx.drawImage(v,0,0,cvs.width,cvs.height);const pixels=ctx.getImageData(0,0,cvs.width,cvs.height);
     const result=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'dontInvert'});
     if(result&&/^[a-f0-9]{64}$/.test(result.data)){stop();onScan(result.data);return}
    }
    frame.current=requestAnimationFrame(tick);
   };
   tick();
  }catch{if(id===generation.current){stop();setError('Camera unavailable. Paste the handoff code instead.')}}
 }
 return <div className="actions"><video ref={video} hidden={!active} muted playsInline className="scanner-video"/><button className="secondary" type="button" onClick={active?stop:start}>{active?'Stop camera':'Scan handoff QR'}</button>{error&&<p className="notice" role="alert">{error}</p>}</div>;
}
