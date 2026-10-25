import {useEffect,useState} from 'react';
export function useDocumentHidden(){const [hidden,setHidden]=useState(false);useEffect(()=>{const update=()=>setHidden(document.hidden);update();document.addEventListener('visibilitychange',update);return()=>document.removeEventListener('visibilitychange',update)},[]);return hidden}
