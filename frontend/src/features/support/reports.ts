import type {AppBuildInfo} from '../../../../shared/build-info';
import metadata from '../../../package.json';
import {electronBridge} from '../../integrations/electron/bridge';
import {BackendHttpClient} from '../../services/httpClient';
import {isRecord} from '../../types/guards';

export type ReportKind='feedback'|'problem';
export type ReportDraft={category:string;title:string;details:string;steps:string;expected:string;actual:string;impact:'minor'|'normal'|'blocking'};
export const emptyReport=():ReportDraft=>({category:'General',title:'',details:'',steps:'',expected:'',actual:'',impact:'normal'});
export const reportDraftKey=(kind:ReportKind)=>'lymora_support_draft_v1_'+kind;
export function readReportDraft(value:unknown):ReportDraft {
 const draft=emptyReport();if(!isRecord(value)||value.schemaVersion!==1||!isRecord(value.draft))return draft;
 for(const key of ['category','title','details','steps','expected','actual'] as const)if(typeof value.draft[key]==='string')draft[key]=value.draft[key].slice(0,key==='title'?160:key==='category'?80:6000);
 if(['minor','normal','blocking'].includes(String(value.draft.impact)))draft.impact=value.draft.impact as ReportDraft['impact'];
 return draft;
}
export function validateReport(draft:ReportDraft):string|null {
 if(!draft.title.trim()||!draft.details.trim())return 'Add a short title and a description before preparing the report.';
 if(draft.title.length>160||['details','steps','expected','actual'].some(key=>draft[key as keyof ReportDraft].length>6000))return 'Keep the title under 160 characters and each description under 6,000 characters.';
 return null;
}
// Strict allowlist: never export raw diagnostics, tokens, names, addresses, paths or chat text.
export function connectionSummary(value:unknown) {
 if(!isRecord(value))return {available:false};
 const summary:Record<string,boolean|number>={available:true};
 for(const key of ['backendReachable','udpBound','tcpBound','bindFailed','appearOffline','wsConnected'])if(typeof value[key]==='boolean')summary[key]=value[key];
 for(const key of ['onlinePeersCount','allPeersCount','pooledConnectionsCount','wsConnectedClients','uptimeSeconds'])if(typeof value[key]==='number'&&Number.isFinite(value[key])&&value[key]>=0)summary[key]=value[key];
 return summary;
}
export type SupportReport={schemaVersion:1;id:string;kind:ReportKind;createdAt:string;app:{version:string;build:string|null;channel:string};content:ReportDraft;connection?:ReturnType<typeof connectionSummary>};
export async function prepareSupportReport(kind:ReportKind,draft:ReportDraft,includeConnection:boolean):Promise<SupportReport> {
 const problem=validateReport(draft);if(problem)throw new Error(problem);
 let timer:ReturnType<typeof setTimeout>|undefined;
 let info:AppBuildInfo|null=null;
 try{info=await Promise.race([Promise.resolve().then(()=>electronBridge.getAppBuildInfo?.()??null),new Promise<null>(resolve=>{timer=setTimeout(()=>resolve(null),2000)})])}catch{/* Version fallback is the application's real package metadata. */}finally{clearTimeout(timer)}
 const report:SupportReport={schemaVersion:1,id:crypto.randomUUID(),kind,createdAt:new Date().toISOString(),app:{version:info?.version||metadata.version,build:info?.buildLabel??null,channel:info?.channel||'unpackaged'},content:{...draft,title:draft.title.trim(),details:draft.details.trim()}};
 if(includeConnection){try{report.connection=connectionSummary(await new BackendHttpClient().request('/api/diagnostics',{},2000))}catch{report.connection={available:false}}}
 return report;
}
export function exportSupportReport(report:SupportReport) {
 const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
 const link=document.createElement('a');link.href=url;link.download='lymora-'+report.kind+'-'+report.id+'.json';document.body.append(link);
 try{link.click()}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
}
