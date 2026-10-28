import {MAX_FILE_SIZE} from '../../services/fileTransfer';
export const MAX_PENDING_FILES=10;
export function validateQueuedFiles(files:readonly Pick<File,'name'|'size'>[],existing:number):string|null{
 if(!files.length)return 'Choose files, not folders.';
 if(existing+files.length>MAX_PENDING_FILES)return 'You can review up to 10 files at a time.';
 for(const file of files){
  if(!file.name.trim()||file.name.length>255||/[\\/\x00-\x1f]/.test(file.name))return 'Choose files with valid names.';
  if(!Number.isSafeInteger(file.size)||file.size<0||file.size>MAX_FILE_SIZE)return file.name+' exceeds the 25 MiB file limit.';
 }
 return null;
}
