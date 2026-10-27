import * as fs from 'node:fs';
import * as path from 'node:path';
import type { SetupPreferences, SetupRequest } from '../../shared/setup';

export function emptyPreferences(): SetupPreferences { return {version:1,completed:false,displayName:'',lanAccess:false,notifications:false}; }
export function validateSetup(request: SetupRequest): SetupRequest {
  if (!request || typeof request.displayName!=='string' || !request.displayName.trim() || [...request.displayName.trim()].length>64 || /[\x00-\x1f\x7f]/.test(request.displayName) || request.lanAccess!==true || typeof request.notifications!=='boolean') throw new Error('Enter a display name and explicitly allow local-network access.');
  return {displayName:request.displayName.trim(),lanAccess:true,notifications:request.notifications};
}
export function readPreferences(file: string): SetupPreferences {
  try {
    const value=JSON.parse(fs.readFileSync(file,'utf8'));
    if (value.version!==1) return emptyPreferences();
    const valid=validateSetup(value);
    return {...valid,version:1,completed:value.completed===true,completedAt:typeof value.completedAt==='string'?value.completedAt:undefined};
  } catch { return emptyPreferences(); }
}
export function writePreferences(file: string, value: SetupPreferences) {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const temporary=file+'.tmp';
  fs.writeFileSync(temporary,JSON.stringify(value,null,2)+'\n',{mode:0o600});
  fs.renameSync(temporary,file);
}
export function suggestedName(database: string) {
  try { const name=JSON.parse(fs.readFileSync(database,'utf8')).profile?.displayName; return typeof name==='string'&&name.trim()&&name.length<=64?name.trim():''; } catch { return ''; }
}
