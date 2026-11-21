import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AddPeerDialog from '../src/features/contacts/AddPeerDialog';
import PeerDiagnosticDialog from '../src/features/diagnostics/PeerDiagnosticDialog';

const peer = { id: 'peer-1', displayName: 'Studio PC', ipAddress: '10.20.4.8', tcpPort: 8889, status: 'ONLINE' as const, lastSeenEpochMs: 0 };
const baseProps = {
  isLight: true,
  diagnosePeerModal: peer,
  setDiagnosePeerModal: () => {},
  myProfile: { ipAddress: '192.168.1.10', hostname: 'Local PC' },
  isProbingPeer: false,
  setCopiedTestNetCommand: () => {},
  copiedTestNetCommand: false,
  handleRunPeerDiagnostic: () => {},
};

test('peer diagnostics describe a successful probe as TCP reachability only', () => {
  const html = renderToStaticMarkup(React.createElement(PeerDiagnosticDialog, {
    ...baseProps,
    probeResult: { success: true, host: peer.ipAddress, port: peer.tcpPort },
  }));

  assert.match(html, /TCP port 8889 accepted a connection/);
  assert.match(html, /does not verify Lymora authentication, device identity, or message delivery/);
  assert.doesNotMatch(html, /Handshake Successful/);
  assert.doesNotMatch(html, /2ms/);
  assert.doesNotMatch(html, /Subnet Mismatch/);
});

test('peer diagnostics offer route-aware, narrow firewall guidance without a broad command', () => {
  const html = renderToStaticMarkup(React.createElement(PeerDiagnosticDialog, {
    ...baseProps,
    probeResult: { success: false, host: peer.ipAddress, port: peer.tcpPort, code: 'ETIMEDOUT' },
  }));

  assert.match(html, /different subnets when routing and firewall rules allow it/);
  assert.match(html, /add the device by its reachable address/);
  assert.match(html, /network profile you trust/);
  assert.doesNotMatch(html, /profile=any/);
  assert.doesNotMatch(html, /same Wi-Fi or mobile hotspot/);
});

test('manual device entry explains reachable routed and VPN addresses', () => {
  const html = renderToStaticMarkup(React.createElement(AddPeerDialog, {
    setIsAddPeerOpen: () => {},
    manualIp: '',
    setManualIp: () => {},
    manualPort: '8889',
    setManualPort: () => {},
    manualName: '',
    setManualName: () => {},
    handleAddManualPeer: () => {},
  }));

  assert.match(html, /reachable network/);
  assert.match(html, /routed or VPN connections/);
  assert.doesNotMatch(html, /same local network/);
});
