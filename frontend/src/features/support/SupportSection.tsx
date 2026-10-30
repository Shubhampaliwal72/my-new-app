import {useId,useState} from 'react';
import {BookOpen,LifeBuoy,Mail,MessageSquare,Search,ShieldAlert} from 'lucide-react';
import {helpArticles,supportContact} from './content';
import ReportForm from './ReportForm';

export default function SupportSection() {
 const [page,setPage]=useState<'help'|'contact'|'feedback'|'problem'>('help'),[query,setQuery]=useState(''),id=useId();
 const pages=[['help','Help',BookOpen],['contact','Contact',Mail],['feedback','Feedback',MessageSquare],['problem','Report a problem',ShieldAlert]] as const;
 const articles=helpArticles.filter(article=>(article.title+' '+article.text).toLowerCase().includes(query.trim().toLowerCase()));
 return <section className="support-section" aria-label="Help and support">
  <div className="support-heading"><span><LifeBuoy size={22}/></span><div><h3>Help & support</h3><p className="ui-muted">Quick answers and a place to share your experience.</p></div></div>
  <div className="support-tabs" role="tablist" aria-label="Support sections">{pages.map(([key,label,Icon],index)=><button id={id+'-'+key} key={key} type="button" role="tab" aria-selected={page===key} aria-controls={id+'-panel'} tabIndex={page===key?0:-1} onClick={()=>setPage(key)} onKeyDown={event=>{const direction=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0,next=event.key==='Home'?0:event.key==='End'?pages.length-1:direction?(index+direction+pages.length)%pages.length:-1;if(next>=0){event.preventDefault();setPage(pages[next][0]);event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus()}}}><Icon size={15}/>{label}</button>)}</div>
  <div role="tabpanel" id={id+'-panel'} aria-labelledby={id+'-'+page}>
   {page==='help'&&<><label className="support-search"><Search size={17}/><span className="sr-only">Search help</span><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search help" maxLength={120}/></label><div className="support-articles">{articles.map(article=><details key={article.title}><summary>{article.title}</summary><p>{article.text}</p></details>)}</div>{!articles.length&&<p className="ui-muted" role="status">No matching answers. Try another word or describe the issue in Report a problem.</p>}</>}
   {page==='contact'&&<div className="support-contact"><h4>Contact Lymora</h4><p className="support-demo-note">{supportContact.demo?'Demo contact details — support delivery is not connected.':'Support contact details'}</p><dl><div><dt>Email</dt><dd>{supportContact.email}</dd></div><div><dt>Support website</dt><dd>{supportContact.website}</dd></div></dl><p className="ui-muted">You can prepare a feedback or problem report here without an internet connection. Reports stay on your device until you choose to share them.</p></div>}
   {(page==='feedback'||page==='problem')&&<ReportForm key={page} kind={page==='problem'?'problem':'feedback'}/>}
  </div>
 </section>;
}
