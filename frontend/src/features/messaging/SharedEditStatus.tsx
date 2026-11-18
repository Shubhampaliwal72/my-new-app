import type {SharedMessageEdit} from '../../types/messenger';
import {sharedEditLabel} from './sharedEdits';

export default function SharedEditStatus({edit}:{edit?:SharedMessageEdit}) {
 if(!edit||edit.revision==='0')return null;
 const note=edit.state==='received'?`Author revision ${edit.revision} saved on this device.`:`Author revision ${edit.revision}. ${edit.confirmed} of ${edit.intended} intended devices confirmed this exact text. ${edit.excluded} original recipients excluded. Confirmation does not mean read. Paused edits require reviewing the original, group membership or pairing before a new edit.`;
 return <span className="local-edit-label" data-shared-edit-state={edit.state} title={note}>{sharedEditLabel(edit)}</span>;
}
