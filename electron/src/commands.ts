import { exec } from 'child_process';
// These commands are startup/shutdown or explicit maintenance actions. Their
// deadlines never block IPC, WebSocket callbacks or notification processing.
export function runCommand(command: string, options: {
    timeout?: number;
    encoding?: string;
    stdio?: unknown;
} = {}): Promise<string> {
    return new Promise((resolve, reject) => {
        exec(command, { windowsHide: true, timeout: options.timeout ?? 2500, maxBuffer: 1024 * 1024, encoding: 'utf8' }, (error, stdout) => {
            if (error)
                reject(error);
            else
                resolve(stdout);
        });
    });
}
