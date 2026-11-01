import type {Message} from '../../types/messenger';
import {isRecord} from '../../types/guards';

/** Legacy history has only text; classification affects recovery UI, never trust. */
export function connectionIssue(message:Pick<Message,'errorCode'|'errorMessage'>):'changed'|'blocked'|null{
 if(message.errorCode==='DEVICE_KEY_CHANGED')return 'changed';
 if(message.errorCode==='DEVICE_BLOCKED')return 'blocked';
 if(/saved key changed|device key changed|saved connection changed|previous device key/i.test(message.errorMessage||''))return 'changed';
 if(/this device is blocked/i.test(message.errorMessage||''))return 'blocked';
 return null;
}
export function responseErrorCode(error:unknown):string|undefined{
 if(!isRecord(error))return;
 const payload=isRecord(error.payload)?error.payload:error;
 return typeof payload.errorCode==='string'?payload.errorCode:undefined;
}
