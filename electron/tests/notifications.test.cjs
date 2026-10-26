const test=require('node:test'),assert=require('node:assert/strict');
const {NotificationGate,NotificationFrames}=require('../dist/notifications.js');
function frame(message){return 'MESSAGE\ndestination:/topic/messages\n\n'+JSON.stringify(message)+'\0'}
const incoming=(id,peer)=>({id,body:'Hello 👋',from:'Remote',senderPeerId:peer,outgoing:false,status:'DELIVERED',type:'text'});
test('both directions notify when unfocused, including a focused window showing another conversation',()=>{
 for(const peer of ['192.0.2.1:8889','192.0.2.2:8889']){
  const gate=new NotificationGate();const parser=new NotificationFrames();
  const message=parser.push(frame(incoming('new-'+peer,peer)))[0];
  assert.equal(gate.decide(message,true,new Set(['another-peer'])),'notify');
  assert.equal(gate.decide(message,false,new Set()),'duplicate');
  assert.equal(gate.decide({...message,id:'viewed'},true,new Set([peer])),'viewed');
  assert.equal(gate.decide({...message,id:'tray'},false,new Set([peer])),'notify');
 }
});
test('fragmented and combined STOMP messages preserve emoji; control, read and outgoing events never notify',()=>{
 const parser=new NotificationFrames();assert.deepEqual(parser.push('\nCONNE'),[]);assert.equal(parser.connected,false);
 parser.push('CTED\nversion:1.2\n\n\0');assert.equal(parser.connected,true);
 const text=frame(incoming('a','peer'));assert.deepEqual(parser.push(text.slice(0,25)),[]);
 assert.equal(parser.push(text.slice(25)+frame(incoming('b','peer'))).length,2);
 for(const override of [{outgoing:true},{type:'TYPING'},{type:'CLEAR_CHAT'},{status:'READ'}])assert.equal(parser.push(frame({...incoming('ignored','peer'),...override})).length,0);
 const file=parser.push(frame({...incoming('file','peer'),type:'FILE',fileAttachment:{name:'Report.pdf'}}))[0];assert.equal(file.fileAttachment.name,'Report.pdf');
});

test('group notifications use the group conversation rather than a direct-message identity',()=>{
 const parser=new NotificationFrames(),gate=new NotificationGate();
 const groupId='a'.repeat(32),message=parser.push(frame({...incoming('group-message','peer'),groupId,groupName:'Team'}))[0];
 assert.equal(message.groupId,groupId);assert.equal(message.groupName,'Team');
 assert.equal(gate.decide(message,true,new Set(['group:'+groupId])),'viewed');
 assert.equal(gate.decide({...message,id:'another-message'},true,new Set(['peer'])),'notify');
});
