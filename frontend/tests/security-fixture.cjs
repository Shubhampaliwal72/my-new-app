// UI-only privacy fixture. Real automatic TLS/key learning is exercised in Go.
module.exports = function securityFixture({ peers }) {
  const contacts = [];
  return {
    contacts,
    forget() { contacts.length = 0; },
    remember(target) {
      const peer = peers.find(peer => peer.id === target);
      if (peer && !contacts.some(contact => contact.conversation === target)) contacts.push({ deviceId: 'device-' + peers.indexOf(peer)+'-'+contacts.length, name: peer.displayName, conversation: peer.id, address: peer.id, fingerprint: '', revoked: false });
    },
    route(pathname, body, method) {
      if (pathname !== '/api/security') return undefined;
      if (method === 'GET') return { contacts };
      if (!['revoke', 'unblock', 'forget'].includes(body.action)) throw new Error('Device approval action was unexpectedly requested');
      const contact = contacts.find(row => row.deviceId === body.id);
      if (!contact) throw new Error('No saved device');
      contact.revoked = body.action !== 'unblock';
      if (body.action === 'forget') contact.conversation = '';
      return { ok: true };
    },
  };
};
