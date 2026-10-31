// UI-only public security API fixture. Real pairing/TLS is tested in Go.
module.exports = function securityFixture({ peers }) {
  const code = '12345678'.repeat(8), sessions = [];
  const contactFor = peer => ({ deviceId: 'device-v1-' + String(peers.indexOf(peer) + 2).padStart(64, '0'), fingerprint: code, name: peer.displayName, conversation: peer.id, address: peer.id, revoked: false });
  const contacts = peers.map(contactFor); // Other renderer tests exercise already-connected devices.
  const requestFor = (peer, outgoing) => ({ id: code, comparison: code, fingerprint: code, deviceId: contactFor(peer).deviceId, name: peer.displayName, address: peer.id, expiresAt: Date.now() + 120000, outgoing, state: outgoing ? 'waiting' : 'compare' });
  const forget = () => { const index = contacts.findIndex(row => row.conversation === peers[0].id); if (index >= 0) contacts.splice(index, 1); sessions.length = 0; };
  const complete = () => { const request = sessions[0]; request.state = 'paired'; const accepted = contactFor(peers.find(peer => peer.id === request.address)), existing = contacts.find(row => row.deviceId === request.deviceId); if (existing) Object.assign(existing, accepted); else contacts.push(accepted); };
  return {
    sessions, contacts, forget, complete,
    review() { forget(); sessions.push(requestFor(peers[0], false)); },
    route(pathname, body, method) {
      if (pathname !== '/api/security') return undefined;
      if (method === 'GET') return { deviceId: 'device-v1-' + 'a'.repeat(64), fingerprint: 'abcdef12'.repeat(8), candidates: peers, sessions, contacts };
      if (body.action === 'connect') { sessions.length = 0; sessions.push(requestFor(peers.find(peer => peer.id === body.target), true)); }
      if (body.action === 'confirm' || body.action === 'accept') complete();
      if (body.action === 'cancel') sessions.splice(sessions.findIndex(row => row.id === body.id), 1);
      if (body.action === 'revoke') contacts.find(row => row.deviceId === body.id).revoked = true;
      return { ok: true };
    },
  };
};
