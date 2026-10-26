import { UserRound, Wifi, WifiOff } from 'lucide-react';

/** Presence describes reachability, never message delivery or read state. */
export default function Presence({ online, self = false }: { online: boolean; self?: boolean }) {
  const Icon = self ? UserRound : online ? Wifi : WifiOff;
  return <span className={'ui-presence ' + (online ? 'is-online' : '')}>
    <Icon size={12} aria-hidden="true" />{self ? 'This device' : online ? 'Online' : 'Offline'}
  </span>;
}
