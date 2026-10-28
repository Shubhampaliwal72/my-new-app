import {useRef,useState,useEffect} from 'react';
import {uploadFile} from '../../services/fileTransfer';
import {errorMessage} from '../../types/guards';
import {mergeMessage} from './messages';
import type {useConversations} from './useConversations';
type Options=Pick<ReturnType<typeof useConversations>,'selectedPeerId'|'setMessages'>;
export function useFileSharing({selectedPeerId,setMessages}:Options){
 const [fileUploadName,setFileUploadName]=useState(''),[fileError,setFileError]=useState('');
 const active=useRef<AbortController|null>(null),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;active.current?.abort()}},[]);
 useEffect(()=>()=>active.current?.abort(),[selectedPeerId]);
 const handleSendFile=async(file:File,id:string=crypto.randomUUID()):Promise<boolean>=>{
  if(!selectedPeerId||selectedPeerId==='self-station'||active.current)return false;
  const target=selectedPeerId,controller=new AbortController();active.current=controller;
  setFileError('');setFileUploadName(file.name);
  try{const message=await uploadFile(file,target,id,controller.signal);setMessages(previous=>({...previous,[target]:mergeMessage(previous[target]||[],message)}));return true;}
  catch(error){if(mounted.current)setFileError(controller.signal.aborted?'Upload cancelled. Files already sent stay in the chat.':errorMessage(error,'File could not be sent.'));return false;}
  finally{if(active.current===controller)active.current=null;if(mounted.current)setFileUploadName('');}
 };
 return{handleSendFile,fileUploadName,fileError,cancelFileUpload:()=>active.current?.abort()};
}
