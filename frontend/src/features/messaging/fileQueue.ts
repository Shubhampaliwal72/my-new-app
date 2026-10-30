export type FolderEntry={file:File;path:string};
export type FolderUpload={name:string;entries:FolderEntry[]};
export type AttachmentSelection=File|FolderUpload;
export type TransferProgress={phase:'uploading'|'preparing'|'sending';percent?:number};
export function isFolder(value:AttachmentSelection):value is FolderUpload {return 'entries' in value}
export function selectionSize(value:AttachmentSelection) {return isFolder(value)?value.entries.reduce((sum,entry)=>sum+entry.file.size,0):value.size}
export function validateQueuedFiles(files:readonly Pick<File,'name'|'size'>[],_existing=0):string|null {
 if(!files.length)return 'This selection contains no readable files.';
 for(const file of files){
  if(!file.name.trim()||new TextEncoder().encode(file.name).length>255||/[\\/\x00-\x1f]/.test(file.name))return 'Choose files with valid names.';
  if(!Number.isSafeInteger(file.size)||file.size<0)return 'The selected file size could not be read.';
 }
 return null;
}
export function folderFromFiles(files:File[]):FolderUpload {
 const entries=files.map(file=>({file,path:file.webkitRelativePath||file.name}));
 return {name:entries[0]?.path.split('/')[0]||'Folder',entries};
}

// Chromium supplies directory entries for Explorer drops. readEntries returns batches.
export async function readDroppedSelections(items:DataTransferItem[],fallback:File[]):Promise<AttachmentSelection[]> {
 const result:AttachmentSelection[]=[];
 for(const item of items.filter(item=>item.kind==='file')){
  const entry=item.webkitGetAsEntry?.();
  if(entry?.isDirectory){
   const entries:FolderEntry[]=[];
   const visit=async(node:FileSystemEntry,relative:string):Promise<void>=>{
    if(node.isFile){const file=await new Promise<File>((resolve,reject)=>(node as FileSystemFileEntry).file(resolve,reject));entries.push({file,path:relative});return}
    if(typeof (node as FileSystemDirectoryEntry).createReader!=='function')throw new Error('Could not read this folder. Use the folder picker to try again.');
    const reader=(node as FileSystemDirectoryEntry).createReader();
    for(;;){const batch=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject));if(!batch.length)break;for(const child of batch)await visit(child,relative+'/'+child.name)}
   };
   await visit(entry,entry.name);if(!entries.length)throw new Error('The folder '+entry.name+' contains no readable files.');
   result.push({name:entry.name,entries});
  }else{const file=item.getAsFile();if(file)result.push(file)}
 }
 return result.length?result:fallback;
}
