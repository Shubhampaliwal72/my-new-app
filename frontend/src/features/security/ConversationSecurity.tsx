import {ShieldCheck, ShieldAlert, ShieldQuestion} from 'lucide-react';
import {openDeviceSecurity} from './api';
import {useDeviceSecurity} from './DeviceSecurityProvider';
import {deviceSecuritySummary, type SecuritySummary} from './securitySummary';

export function SecurityIndicator({summary, onClick}: {summary:SecuritySummary; onClick:()=>void}) {
  const Icon = summary.state === 'paired' ? ShieldCheck : ['checking','unavailable','unknown','self'].includes(summary.state) ? ShieldQuestion : ShieldAlert;
  return <button type="button" className="conversation-security ui-icon-button" data-security-state={summary.state}
    aria-label={`Device security: ${summary.label}. Open device details`} data-tooltip={`${summary.label}. ${summary.description}`} onClick={onClick}>
    <Icon size={15} aria-hidden="true"/><span>{summary.label}</span>
  </button>;
}

export default function ConversationSecurity({target}:{target:string}) {
  const model = useDeviceSecurity();
  if (target === 'self-station') return null;
  return <SecurityIndicator summary={deviceSecuritySummary(model,target)} onClick={()=>openDeviceSecurity(target)}/>;
}
