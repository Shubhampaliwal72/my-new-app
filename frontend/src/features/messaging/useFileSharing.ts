import {useRef,useState,useEffect} from 'react';
import {uploadFile} from '../../services/fileTransfer';
import {errorMessage} from '../../types/guards';
import {mergeMessage} from './messages';
import type {useConversations} from './useConversations';

type Options=Pick<ReturnType<typeof useConversations>,'selectedPeerId'|'setMessages'>;
export function useFileSharing({selectedPeerId,setMessages}:Options){
 const [fileUploadName,setFileUploadName]=useState('');const [fileError,setFileError]=useState('');
 const busy=useRef(false);const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const handleSendFile=async(file:File)=>{
  if(!selectedPeerId||busy.current)return;const target=selectedPeerId;
  busy.current=true;setFileError('');setFileUploadName(file.name);
  try{const message=await uploadFile(file,target,crypto.randomUUID());setMessages(previous=>({...previous,[target]:mergeMessage(previous[target]||[],message)}));}
  catch(error){if(mounted.current)setFileError(errorMessage(error,'File could not be sent.'));}
  finally{busy.current=false;if(mounted.current)setFileUploadName('');}
 };
 return{handleSendFile,fileUploadName,fileError};
}
