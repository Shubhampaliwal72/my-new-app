import { CONFIG } from '../../config/env';
import { BackendHttpClient } from '../../services/httpClient';
import { readGroup, readGroupMessage } from './types';
import type {GroupChange} from './types';

const http = new BackendHttpClient(CONFIG.backendUrl);
const post = (body?: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
export const groupsApi = {
  async manage(id:string,change:GroupChange){const group=readGroup(await http.request(`/api/groups/${encodeURIComponent(id)}/manage`,post(change)));if(!group)throw new Error('Invalid group update response');return group;},
  async list() { const rows = await http.request<unknown>('/api/groups'); if (!Array.isArray(rows)) throw new Error('Invalid group list'); return rows.map(readGroup).filter(row => row !== null); },
  async create(name: string, members: string[]) { const group = readGroup(await http.request('/api/groups', post({ name, members }))); if (!group) throw new Error('Invalid group response'); return group; },
  async history(id: string) { const rows = await http.request<unknown>(`/api/groups/${encodeURIComponent(id)}/messages`); if (!Array.isArray(rows)) throw new Error('Invalid group history'); return rows.map(readGroupMessage).filter(row => row !== null); },
  async send(group: string, id: string, body: string,replyToMessageId?:string,kind?:'announcement') { const message = readGroupMessage(await http.request(`/api/groups/${encodeURIComponent(group)}/messages`, post({ id, body,replyToMessageId,kind }))); if (!message) throw new Error('Invalid group message response'); return message; },
  async read(id: string) { await http.request(`/api/groups/${encodeURIComponent(id)}/read`, post()); },
  async retryInvitations(id: string) { await http.request(`/api/groups/${encodeURIComponent(id)}/invitations/retry`, post()); },
};
