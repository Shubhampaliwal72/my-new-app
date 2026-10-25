export interface TypingClock {
    now(): number;
    set(callback: () => void, ms: number): unknown;
    clear(timer: unknown): void;
}
const clock: TypingClock = { now: () => Date.now(), set: (callback, ms) => setTimeout(callback, ms), clear: timer => clearTimeout(timer as ReturnType<typeof setTimeout>) };
export class LocalTyping {
    active = false;
    peer = '';
    idle: unknown;
    refresh: unknown;
    private lastInput = 0;
    private counter: number;
    constructor(private emit: (peer: string, typing: boolean, counter: number) => void, private time: TypingClock = clock) { this.counter = time.now() * 1000; }
    private send(typing: boolean) {
        // Each peer receives an increasing subsequence. Address changes cannot
        // restart it below a stopped event already observed by the same device.
        this.emit(this.peer, typing, ++this.counter);
    }
    input(peer: string, text: string) { if (this.peer && this.peer !== peer)
        this.stop(); this.peer = peer; if (!text.trim()) {
        this.stop();
        return;
    } this.lastInput = this.time.now(); if (!this.active) {
        this.active = true;
        this.send(true);
        this.scheduleRefresh();
    } this.time.clear(this.idle); this.idle = this.time.set(() => this.stop(), 3000); }
    private scheduleRefresh() { this.refresh = this.time.set(() => { if (this.active && this.time.now() - this.lastInput < 3000) {
        this.send(true);
        this.scheduleRefresh();
    } }, 3000); }
    stop() { this.time.clear(this.idle); this.time.clear(this.refresh); if (this.active)
        this.send(false); this.active = false; }
}
export class RemoteTyping {
    private rows = new Map<string, {
        keys: string[];
        timer: unknown;
    }>();
    private counters = new Map<string, number>();
    constructor(private changed: (keys: Map<string, number>) => void, private time: TypingClock = clock) { }
    receive(peer: string, keys: string[], typing: boolean, counter = 0) { if (counter > 0) {
        if (counter <= (this.counters.get(peer) || 0))
            return;
        this.counters.set(peer, counter);
    } this.hide(keys); if (!typing)
        return; this.rows.set(peer, { keys, timer: this.time.set(() => this.hide(keys), 5000) }); this.publish(); }
    hide(keys: string[]) { for (const [peer, row] of this.rows)
        if (row.keys.some(key => keys.includes(key))) {
            this.time.clear(row.timer);
            this.rows.delete(peer);
        } this.publish(); }
    dispose() { for (const row of this.rows.values())
        this.time.clear(row.timer); this.rows.clear(); }
    private publish() { const map = new Map<string, number>(); for (const row of this.rows.values())
        for (const key of row.keys)
            map.set(key, this.time.now()); this.changed(map); }
}
