import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const css=readFileSync(new URL('../src/styles/themes.css',import.meta.url),'utf8');
const tailwind=readFileSync(new URL('../src/styles/tailwind.css',import.meta.url),'utf8');
function luminance(hex:string){let digits=hex.replace('#','');if(digits.length===3)digits=[...digits].map(value=>value+value).join('');const rgb=digits.match(/../g)!.map(value=>parseInt(value,16)/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;}
function contrast(a:string,b:string){const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return(values[0]+.05)/(values[1]+.05);}
for(const mode of ['light','dark'])test(`${mode} theme uses readable text, accent, and message colors`,()=>{
 const block=css.match(mode==='light'?/:root,\s*\[data-theme='light'\] \{([^}]+)\}/:/\[data-theme='dark'\],\s*\.dark \{([^}]+)\}/)![1];
 const value=(name:string)=>block.match(new RegExp('--'+name+':\\s*(#[a-f0-9]+)'))![1];
 for(const [fg,bg]of [['fg','bg'],['muted','inset'],['accent-text','surface'],['outgoing-fg','outgoing']])assert.ok(contrast(value(fg),value(bg))>=4.5,`${fg}/${bg} contrast must be at least 4.5`);
 assert.ok(contrast('#ffffff',value('accent'))>=4.5,'primary button label');
 assert.match(tailwind,/@custom-variant dark/);
});
