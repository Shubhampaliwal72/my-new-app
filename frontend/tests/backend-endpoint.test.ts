import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { CONFIG } from '../src/config/env';
import { electronBridge } from '../src/integrations/electron/bridge';
import { configureDesktopBackend } from '../src/integrations/electron/backendEndpoint';
import { BackendHttpClient } from '../src/services/httpClient';
import { errorMessage } from '../src/types/guards';

test('clients created before startup follow the actual protected backend endpoint',async()=>{
  const previous={...CONFIG},method=electronBridge.getBackendEndpoint;
  const server=http.createServer((_request,response)=>{response.setHeader('Content-Type','application/json');response.end('{"ready":true}')});
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=(server.address() as {port:number}).port;
  const client=new BackendHttpClient();
  try{
    electronBridge.getBackendEndpoint=async()=>({httpPort:port,tcpPort:32123,discoveryPort:18888,pid:123});
    await configureDesktopBackend();
    assert.equal(CONFIG.wsUrl,`ws://127.0.0.1:${port}/ws-messenger`);
    assert.equal(client.getBaseUrl(),`http://127.0.0.1:${port}`);
    assert.deepEqual(await client.request('/api/health'),{ready:true});
    electronBridge.getBackendEndpoint=async()=>({httpPort:-1,tcpPort:32123,discoveryPort:18888,pid:123});
    await assert.rejects(configureDesktopBackend());
  }finally{Object.assign(CONFIG,previous);electronBridge.getBackendEndpoint=method;await new Promise<void>(resolve=>server.close(()=>resolve()))}
});
test('onboarding errors omit Electron implementation boilerplate',()=>{
  assert.equal(errorMessage(new Error("Error invoking remote method 'complete-setup': Error: Close the other Lymora window, then try again.")), 'Close the other Lymora window, then try again.');
});
