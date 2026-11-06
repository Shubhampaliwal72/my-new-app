// Renderer fixture only. Actual LAN fanout/persistence is covered by Go tests.
const crypto = require('node:crypto');
module.exports = function groupsFixture({ peers, profile, broadcast }) {
  const groups = [], histories = new Map();
  function route(pathname, body, method) {
    if (pathname === '/api/groups') {
      if (method === 'GET') return groups;
      const members = [profile, ...peers.filter(peer => body.members.includes(peer.id))].map(peer => ({ id: peer.id, displayName: peer.displayName, hostname: peer.hostname }));
      const group = { revision:1,state:'active',updates:{},securityVersion:1,pendingApproval:false,id: crypto.randomBytes(16).toString('hex'), name: body.name, ownerId: profile.id, selfId: profile.id, createdAt: Date.now(), members, unread: 0, invitations: Object.fromEntries(members.slice(1).map(member => [member.id, 'DELIVERED'])) };
      groups.push(group); histories.set(group.id, []); return group;
    }
    if (!pathname.startsWith('/api/groups/')) return undefined;
    const [, , , id, action] = pathname.split('/'), group = groups.find(group => group.id === id);
    if (!group) return [];
    if(action==='manage'){
      if(body.revision!==group.revision)throw new Error('The group changed on another device; refresh and try again');
      if(['rename','add','remove','close'].includes(body.action)&&group.selfId!==group.ownerId)throw new Error('Only the creator can manage membership');
      if(body.action==='rename')group.name=body.name;
      if(body.action==='remove')group.members=group.members.filter(member=>member.id!==body.memberId);
      if(body.action==='add')for(const peer of peers.filter(peer=>body.members.includes(peer.id)))group.members.push({id:peer.id,displayName:peer.displayName,hostname:peer.hostname});
      if(body.action==='close')group.state='closed';
      if(body.action==='leave')group.state='left';
      if(body.action==='delete'){groups.splice(groups.indexOf(group),1);histories.delete(id)}
      if(['rename','add','remove','close'].includes(body.action))group.revision++;
      broadcast('/topic/groups',{groupId:id});return group;
    }
    if (action === 'read') { group.unread = 0; for (const message of histories.get(id)) message.read = true; return { ok: true }; }
    if (action === 'invitations') return { ok: true };
    if (method === 'GET') return histories.get(id);
    let message = histories.get(id).find(message => message.id === body.id);
    if (message) return message;
    message = { fileAttachment:body.fileAttachment,replyToMessageId:body.replyToMessageId,id: body.id, groupId: id, senderId: profile.id, senderName: profile.displayName, body: body.body, timestamp: Date.now(), outgoing: true, read: true, status: 'SENDING', deliveries: Object.fromEntries(group.members.filter(member => member.id !== profile.id).map(member => [member.id, 'SENDING'])) };
    histories.get(id).push(message);
    setTimeout(() => { message.status = 'DELIVERED'; for (const member of Object.keys(message.deliveries)) message.deliveries[member] = 'DELIVERED'; broadcast('/topic/groups', { groupId: id }); }, 120);
    return message;
  }
  function incoming(id, body) {
    const group = groups.find(group => group.id === id), peer = peers[0];
    const message = { id: crypto.randomUUID(), groupId: id, senderId: peer.id, senderName: peer.displayName, body, timestamp: Date.now(), outgoing: false, read: false, status: 'DELIVERED', deliveries: {} };
    histories.get(id).push(message); group.unread++;
    broadcast('/topic/groups', { groupId: id });
    broadcast('/topic/messages', { ...message, type: 'text', from: peer.displayName, senderPeerId: peer.id, to: profile.id, groupName: group.name });
  }
  return { route, groups, histories, incoming };
};
