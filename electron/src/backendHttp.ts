import * as http from 'http';
// HTTP is local and acceptance is quick. Pending message requests must never
// consume a six-socket budget that blocks typing, health or discovery controls.
export function createBackendHttpAgent() {
    return new http.Agent({ keepAlive: true, maxSockets: Infinity, maxFreeSockets: 8, keepAliveMsecs: 60000, timeout: 30000 });
}
export function backendJSON(port: number, route: string, agent: http.Agent, options?: {method: string; body: unknown}, token?: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
        const body=options?JSON.stringify(options.body):undefined;
        const req = http.request({ hostname: '127.0.0.1', port, path: route, agent, method:options?.method||'GET', headers:{...(body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:{}),...(token?{Authorization:'Bearer '+token}:{})} }, response => {
            let body = '';
            response.setEncoding('utf8');
            response.on('data', chunk => body += chunk);
            response.on('error', reject);
            response.on('end', () => { try {
                if (response.statusCode !== 200)
                    throw new Error(`Backend HTTP ${response.statusCode}`);
                resolve(JSON.parse(body));
            }
            catch (error) {
                reject(error);
            } });
        });
        const timer = setTimeout(() => req.destroy(new Error('Backend snapshot deadline exceeded')), 1500);
        req.once('close', () => clearTimeout(timer));
        req.once('error', reject);
        req.end(body);
    });
}
