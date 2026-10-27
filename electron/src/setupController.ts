import type { SetupPreferences, SetupRequest, SetupStatus } from '../../shared/setup';
import { emptyPreferences, readPreferences, suggestedName, validateSetup, writePreferences } from './desktopPreferences';

/** Construction reads only local settings. Network startup requires authorize(). */
export class SetupController {
  private preferences: SetupPreferences;
  private pending: Promise<SetupStatus> | null = null;
  constructor(private file: string, private database: string, private start: (name: string) => Promise<void>) { this.preferences=readPreferences(file); }
  status():SetupStatus { return {...this.preferences,suggestedDisplayName:this.preferences.displayName||suggestedName(this.database)}; }
  authorize(request:SetupRequest):Promise<SetupStatus> {
    if(this.pending)return this.pending;
    const valid=validateSetup(request);
    this.preferences={...valid,version:1,completed:false};
    writePreferences(this.file,this.preferences);
    this.pending=(async()=>{
      await this.start(valid.displayName);
      const completed:SetupPreferences={...valid,version:1,completed:true,completedAt:new Date().toISOString()};
      writePreferences(this.file,completed);this.preferences=completed;
      return this.status();
    })().finally(()=>{this.pending=null});
    return this.pending;
  }
  notifications(enabled:boolean):SetupStatus {
    if(typeof enabled!=='boolean'||!this.preferences.completed)throw new Error('Complete setup before changing notification preferences.');
    const updated={...this.preferences,notifications:enabled}; writePreferences(this.file,updated); this.preferences=updated; return this.status();
  }
  revoke() { const updated=emptyPreferences(); writePreferences(this.file,updated); this.preferences=updated; }
  permission(permission:string,fromApp:boolean) {
    if(!fromApp || !this.preferences.completed || !this.preferences.lanAccess)return false;
    // Existing explicit Copy buttons need plain-text writes, never clipboard reads.
    if(permission==='clipboard-sanitized-write')return true;
    return permission==='notifications' && this.preferences.notifications;
  }
}
