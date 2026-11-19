import {FILE_LIMITS,folderPathProblem} from './filePolicy';

export type FolderEntry={file:File;path:string};
export type FolderUpload={name:string;entries:FolderEntry[];emptyDirectories?:string[]};
export type AttachmentSelection=File|FolderUpload;
export type TransferProgress={phase:'uploading'|'preparing'|'sending';percent?:number};
export function isFolder(value:AttachmentSelection):value is FolderUpload {return 'entries' in value}
export function selectionSize(value:AttachmentSelection) {return isFolder(value)?value.entries.reduce((sum,entry)=>sum+entry.file.size,0):value.size}
export function validateQueuedFiles(files:readonly Pick<File,'name'|'size'>[],_existing=0):string|null {
 if(!files.length)return 'This selection contains no readable files.';
 if(files.length+_existing>FILE_LIMITS.folderFiles)return `Review at most ${FILE_LIMITS.folderFiles} files at a time. Split this selection before sending.`;
 for(const file of files){
  if(!file.name.trim()||new TextEncoder().encode(file.name).length>255||/[\\/\x00-\x1f]/.test(file.name))return 'Choose files with valid names.';
  if(!Number.isSafeInteger(file.size)||file.size<0)return 'The selected file size could not be read.';
 }
 return null;
}
export function validateSelection(selection:AttachmentSelection):string|null {
 if(!isFolder(selection))return validateQueuedFiles([selection]);
 if(selection.entries.length>FILE_LIMITS.folderFiles)return `Folders can contain at most ${FILE_LIMITS.folderFiles} files. Split this folder before sending.`;
 const directories=selection.emptyDirectories||[];
 if(directories.length>FILE_LIMITS.folderFiles)return `Folders can contain at most ${FILE_LIMITS.folderFiles} directories. Choose a smaller folder.`;
 const seen=new Map<string,'file'|'directory'>();let total=0;
 for(const entry of selection.entries){
  const issue=folderPathProblem(entry.path);if(issue)return issue;
  const key=entry.path.toLowerCase();if(seen.has(key))return 'The folder contains duplicate or conflicting paths.';seen.set(key,'file');
  total+=entry.file.size;if(!Number.isSafeInteger(total))return 'The selected folder size could not be read.';
 }
 for(const path of directories){const issue=folderPathProblem(path);if(issue)return issue;const key=path.toLowerCase();if(seen.has(key))return 'The folder contains duplicate or conflicting paths.';seen.set(key,'directory')}
 for(const [path,kind] of seen){if(kind!=='file')continue;for(const other of seen.keys())if(other.startsWith(path+'/'))return 'A file path conflicts with a nested folder path.'}
 return selection.entries.length?validateQueuedFiles(selection.entries.map(entry=>entry.file)):null;
}
export function folderFromFiles(files:File[]):FolderUpload {
 const entries=files.map(file=>({file,path:file.webkitRelativePath||file.name}));
 return {name:entries[0]?.path.split('/')[0]||'Folder',entries};
}

// Chromium supplies directory entries for Explorer drops. readEntries returns batches.
export async function readDroppedSelections(items:DataTransferItem[],fallback:File[],signal?:AbortSignal):Promise<AttachmentSelection[]> {
 const result:AttachmentSelection[]=[];
 let totalFiles=0,totalDirectories=0;
 const countFile=()=>{if(++totalFiles>FILE_LIMITS.folderFiles)throw new Error(`Review at most ${FILE_LIMITS.folderFiles} files at a time. Split this selection before sending.`)};
 const countDirectory=()=>{if(++totalDirectories>FILE_LIMITS.folderFiles)throw new Error(`Review folders with at most ${FILE_LIMITS.folderFiles} directories. Choose a smaller folder.`)};
 for(const item of items.filter(item=>item.kind==='file')){
  signal?.throwIfAborted();
  const entry=item.webkitGetAsEntry?.();
  if(entry?.isDirectory){
   const entries:FolderEntry[]=[],emptyDirectories:string[]=[];
   const visit=async(node:FileSystemEntry,relative:string):Promise<boolean>=>{
    signal?.throwIfAborted();
    const problem=folderPathProblem(relative);if(problem)throw new Error(problem);
    if(node.isFile){countFile();const file=await new Promise<File>((resolve,reject)=>(node as FileSystemFileEntry).file(resolve,reject));signal?.throwIfAborted();entries.push({file,path:relative});return true}
    countDirectory();
    if(typeof (node as FileSystemDirectoryEntry).createReader!=='function')throw new Error('Could not read this folder. Use the folder picker to try again.');
    const reader=(node as FileSystemDirectoryEntry).createReader();
    let containsEntries=false;
    for(;;){const batch=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject));signal?.throwIfAborted();if(!batch.length)break;for(const child of batch)containsEntries=(await visit(child,relative+'/'+child.name))||containsEntries}
    if(!containsEntries)emptyDirectories.push(relative);
    return true;
   };
   await visit(entry,entry.name);if(!entries.length&&!emptyDirectories.length)throw new Error('The folder '+entry.name+' contains no readable files or folders.');
   result.push({name:entry.name,entries,emptyDirectories});
  }else{const file=item.getAsFile();if(file){countFile();result.push(file)}}
 }
 signal?.throwIfAborted();
 if(!result.length&&fallback.length>FILE_LIMITS.folderFiles)throw new Error(`Review at most ${FILE_LIMITS.folderFiles} files at a time. Split this selection before sending.`);
 return result.length?result:fallback;
}
