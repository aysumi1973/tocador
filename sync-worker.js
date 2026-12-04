/* Runs speech recognition (Whisper, in the browser) to find when each word of a song is sung.
   It runs in a separate worker on purpose: code loaded from outside (the model library) cannot read
   the admin's GitHub key, which lives only in the page's storage. It receives raw audio, returns words with times. */
import {pipeline,env} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.web.min.js';
env.allowLocalModels=false;
let asr=null,loadedModel='';
self.onmessage=async e=>{
 const {audio,lang,model}=e.data||{};
 try{
  if(!asr||loadedModel!==model){
   asr=await pipeline('automatic-speech-recognition',model,{device:'wasm',dtype:'q8',progress_callback:p=>{if(p&&p.status==='progress')self.postMessage({type:'load',file:String(p.file||''),loaded:+p.loaded||0,total:+p.total||0})}});
   loadedModel=model;
  }
  self.postMessage({type:'run'});
  const out=await asr(audio,{return_timestamps:'word',chunk_length_s:30,stride_length_s:5,language:lang||null,task:'transcribe'});
  const chunks=(out&&out.chunks||[]).map(c=>({text:String(c.text||''),t0:+(c.timestamp&&c.timestamp[0])||0}));
  self.postMessage({type:'done',chunks});
 }catch(err){self.postMessage({type:'error',msg:String(err&&err.message||err)})}
};
