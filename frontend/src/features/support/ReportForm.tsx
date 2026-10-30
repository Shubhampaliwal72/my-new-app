import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ClipboardCopy,Download,FileCheck2,RotateCcw} from 'lucide-react';
import {useNotify} from '../../components/ui/Notifications';
import {errorMessage} from '../../types/guards';
import {emptyReport,exportSupportReport,prepareSupportReport,readReportDraft,reportDraftKey,validateReport,type ReportDraft,type ReportKind,type SupportReport} from './reports';

export default function ReportForm({kind}:{kind:ReportKind}) {
 const [draft,setDraft]=useState(()=>{try{const raw=localStorage.getItem(reportDraftKey(kind));return raw&&raw.length<=50000?readReportDraft(JSON.parse(raw)):emptyReport()}catch{return emptyReport()}});
 const [includeConnection,setIncludeConnection]=useState(false),[report,setReport]=useState<SupportReport|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[storageError,setStorageError]=useState(false);
 const notify=useNotify(),mounted=useRef(true),preview=useRef<HTMLElement>(null),problem=kind==='problem';
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useEffect(()=>{try{localStorage.setItem(reportDraftKey(kind),JSON.stringify({schemaVersion:1,draft}));setStorageError(false)}catch{setStorageError(true)}},[kind,draft]);
 const change=<K extends keyof ReportDraft>(key:K,value:ReportDraft[K])=>{setDraft(old=>({...old,[key]:value}));setReport(null);setError('')};
 const prepare=async(event:FormEvent)=>{
  event.preventDefault();if(busy)return;const invalid=validateReport(draft);if(invalid){setError(invalid);return}
  setBusy(true);setError('');
  try{const result=await prepareSupportReport(kind,draft,includeConnection);if(mounted.current){setReport(result);requestAnimationFrame(()=>preview.current?.focus())}}catch(failure){if(mounted.current)setError(errorMessage(failure,'The report could not be prepared.'))}finally{if(mounted.current)setBusy(false)}
 };
 const clear=()=>{setDraft(emptyReport());setReport(null);setIncludeConnection(false);setError('');try{localStorage.removeItem(reportDraftKey(kind))}catch{/* The visible save warning remains. */}};
 return <section className="support-report" aria-label={problem?'Report a problem':'Feedback form'}>
  <div className="settings-section-heading"><h3>{problem?'Report a problem':'Share feedback'}</h3><p className="ui-muted">{problem?'Tell us what happened and how to reproduce it.':'Tell us what works well or what could be better.'} No name or email is required.</p></div>
  <p className="support-local-note">Saved as a draft on this device. Nothing is sent automatically. Leave passwords, private conversations and other secrets out of your report.</p>
  <form className="ui-form" onSubmit={event=>void prepare(event)} aria-busy={busy}>
   <fieldset disabled={busy} className="support-fields">
    <div className="support-field-grid"><label className="ui-field">Category<select value={draft.category} onChange={event=>change('category',event.target.value)}>{['General','Messaging','Files and images','Groups','Notifications','Network','Appearance','Accessibility','Setup and updates','Privacy'].map(category=><option key={category}>{category}</option>)}</select></label>{problem&&<label className="ui-field">Impact<select value={draft.impact} onChange={event=>change('impact',event.target.value as ReportDraft['impact'])}><option value="minor">Small inconvenience</option><option value="normal">A feature is not working</option><option value="blocking">I cannot use the app</option></select></label>}</div>
    <label className="ui-field"><span>Title <span className="ui-muted">(required)</span></span><input required maxLength={160} value={draft.title} onChange={event=>change('title',event.target.value)} placeholder={problem?'For example, a file stays on Sending':'For example, make keyboard navigation easier'}/></label>
    <label className="ui-field"><span>{problem?'What happened?':'Your feedback'} <span className="ui-muted">(required)</span></span><textarea required rows={4} maxLength={6000} value={draft.details} onChange={event=>change('details',event.target.value)}/></label>
    {problem&&<><label className="ui-field"><span>Steps to reproduce <span className="ui-muted">(optional)</span></span><textarea rows={3} maxLength={6000} value={draft.steps} onChange={event=>change('steps',event.target.value)} placeholder="1. Open a conversation&#10;2. Choose a file&#10;3. ..."/></label><div className="support-field-grid"><label className="ui-field">Expected result<textarea rows={3} maxLength={6000} value={draft.expected} onChange={event=>change('expected',event.target.value)}/></label><label className="ui-field">Actual result<textarea rows={3} maxLength={6000} value={draft.actual} onChange={event=>change('actual',event.target.value)}/></label></div></>}
    <label className="support-checkbox"><input type="checkbox" checked={includeConnection} onChange={event=>{setIncludeConnection(event.target.checked);setReport(null)}}/><span>Include a connection summary<small>Only status and counts. No names, addresses, chats, file paths or raw logs.</small></span></label>
   </fieldset>
   <div className="ui-actions support-report-actions"><button type="submit" className="ui-button ui-primary" disabled={busy}><FileCheck2 size={16}/>{busy?'Preparing...':'Review report'}</button><button type="button" className="ui-button" disabled={busy} onClick={clear}><RotateCcw size={15}/>Clear draft</button></div>
  </form>
  {storageError&&<p className="ui-error" role="alert">This draft could not be saved locally. Copy or export your report before closing Settings.</p>}{error&&<p className="ui-error" role="alert">{error}</p>}
  {report&&<section ref={preview} tabIndex={-1} className="support-report-preview" aria-label="Report preview"><h4>Review before sharing</h4><p className="ui-muted">This report has not been submitted. Save or copy it, then share it through your chosen channel when real support details are available.</p><pre>{JSON.stringify(report,null,2)}</pre><div className="ui-actions"><button type="button" className="ui-button ui-primary" onClick={()=>{try{exportSupportReport(report)}catch{notify('The report could not be saved. Try copying it instead.')}}}><Download size={16}/>Save report</button><button type="button" className="ui-button" onClick={()=>{void (navigator.clipboard?.writeText(JSON.stringify(report,null,2))??Promise.reject(new Error('Clipboard unavailable'))).then(()=>notify('Report copied. Nothing has been sent.','success')).catch(()=>notify('The report could not be copied. Try Save report instead.'))}}><ClipboardCopy size={16}/>Copy report</button></div></section>}
 </section>;
}
