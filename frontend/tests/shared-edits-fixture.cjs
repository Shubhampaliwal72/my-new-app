'use strict';
// Renderer contract fixture only. Real identity, durability and LAN admission
// are covered by Go paired-device tests, not this in-memory endpoint.
module.exports=({messages,groupFixture,broadcast})=>{
 const state={failNext:false};
 state.route=(path,body,method)=>{
  if(path!=='/api/message-edits')return;
  const group=body.peerId?.startsWith('group:')?body.peerId.slice(6):null;
  const list=group?groupFixture.histories.get(group)||[]:messages;
  const message=list.find(m=>m.id===body.messageId&&(group||m.to===body.peerId));
  if(method!=='PUT'||!message?.sharedEdit?.eligible||state.failNext||body.expectedAuthorRevision!==message.sharedEdit.revision){state.failNext=false;throw Error('Shared text changed; keep your draft and reopen the editor');}
  message.sharedEdit={...message.sharedEdit,revision:String(BigInt(message.sharedEdit.revision)+1n),body:body.body,editedAt:Date.now(),confirmed:0,state:'pending'};
  broadcast('/topic/messages/edited',{peerId:body.peerId});return {queued:true};
 };
 return state;
};
