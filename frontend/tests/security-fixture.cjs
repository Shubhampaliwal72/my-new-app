// UI-only public security API fixture. Real pairing/TLS is tested in Go.
module.exports = function securityFixture({ peers }) {
  const code = '12345678'.repeat(8), sessions = [], contacts = [];
  return {
    sessions, contacts,
    review() { sessions.push({ id: code, comparison: code, fingerprint: code, deviceId: 'device-v1-' + 'b'.repeat(64), name: peers[0].displayName, address: peers[0].id, expiresAt: Date.now() + 120000, state: 'compare' }); },
    route(pathname, body, method) {
      if (pathname !== '/api/security') return undefined;
      if (method === 'GET') return { deviceId: 'device-v1-' + 'a'.repeat(64), fingerprint: 'abcdef12'.repeat(8), candidates: peers, sessions, contacts };
      if (body.action === 'confirm') { const session = sessions.find(row => row.id === body.id); session.state = 'waiting'; }
      if (body.action === 'cancel') sessions.splice(sessions.findIndex(row => row.id === body.id), 1);
      if (body.action === 'revoke') contacts.find(row => row.deviceId === body.id).revoked = true;
      return { ok: true };
    },
  };
};
