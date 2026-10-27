import { Leaf, Moon, Sparkles, Sun, UserRound } from 'lucide-react';
import type { AvatarId } from '../../../../shared/setup';
const avatars = { initials: UserRound, sun: Sun, leaf: Leaf, spark: Sparkles, moon: Moon };
export function ProfileAvatar({ id = 'initials', name = '' }: { id?: AvatarId; name?: string }) {
  const Icon = avatars[id] || UserRound;
  return <span className="profile-avatar" aria-label="Your avatar">{id === 'initials' && name ? name.trim().slice(0, 2).toUpperCase() : <Icon size={24} aria-hidden="true" />}</span>;
}
type Props = { team: string; avatarId: AvatarId; change: (team: string, avatar: AvatarId) => void; disabled?: boolean };
export default function ProfileFields({ team, avatarId, change, disabled }: Props) {
  return <details className="profile-details"><summary>Add profile details <span className="ui-muted">(optional)</span></summary>
    <label className="ui-field">Team<input name="team" value={team} maxLength={64} disabled={disabled} autoComplete="organization" onChange={event => change(event.target.value, avatarId)} /></label>
    <fieldset disabled={disabled}><legend>Avatar</legend><div className="avatar-options">{(Object.entries(avatars) as [AvatarId, typeof UserRound][]).map(([id, Icon]) => <button type="button" key={id} aria-label={`${id === 'initials' ? 'Default' : id} avatar`} aria-pressed={avatarId === id} onClick={() => change(team, id)}><Icon size={20} aria-hidden="true" /></button>)}</div></fieldset>
    <small className="ui-muted">Your team and avatar stay on this device.</small>
  </details>;
}
