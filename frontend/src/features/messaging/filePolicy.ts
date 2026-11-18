import config from '../../../../backend-go/app-config.json';

// Advisory mirror; a Go contract test checks it against authoritative defaults.
export const FILE_LIMITS=config.attachmentLimits;
export function folderPathProblem(path:string):string|null {
 if(!path||new TextEncoder().encode(path).length>4096||/[\\:\x00-\x1f]/.test(path))return 'Choose a folder with valid relative file paths.';
 const parts=path.split('/');
 if(parts.length>FILE_LIMITS.pathSegments)return `Folders can contain at most ${FILE_LIMITS.pathSegments} path segments. Choose a shallower folder.`;
 if(parts.some(part=>!part||part==='.'||part==='..'||/[<>"|?*]/.test(part)||/[. ]$/.test(part)))return 'Choose a folder with valid relative file paths.';
 return null;
}
