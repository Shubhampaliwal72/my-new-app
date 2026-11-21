import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import WelcomeSetup from '../src/features/onboarding/WelcomeSetup';
import { emptyPreferences, migratePreferences } from '../src/features/onboarding/preferences';

test('completed version 1 users skip new setup without being opted into new preferences', () => {
  const saved = migratePreferences({ version:1,completed:true,displayName:'Existing',lanAccess:true,notifications:true });
  assert.equal(saved.completed,true);assert.equal(saved.notifications,true);assert.equal(saved.startWithWindows,false);assert.equal(saved.avatarId,'initials');
  assert.equal(saved.version,2);assert.equal(saved.team,'');assert.deepEqual(saved.quietHours,{enabled:false,start:'22:00',end:'07:00'});
});
test('quiet-hours migration preserves valid schedules and safely resets malformed legacy values',()=>{
 const schedule={enabled:true,start:'21:30',end:'06:15'};
 assert.deepEqual(migratePreferences({version:2,displayName:'Existing',quietHours:schedule}).quietHours,schedule);
 assert.deepEqual(migratePreferences({version:2,displayName:'Existing',quietHours:{enabled:true,start:'25:00',end:'06:15'}}).quietHours,{enabled:false,start:'22:00',end:'07:00'});
});
test('three-step setup only shows relevant fields and makes no unsupported security promises', () => {
  for(const step of [0,1,2] as const){
    const html=renderToStaticMarkup(createElement(WelcomeSetup,{initial:{...emptyPreferences(),currentStep:step,displayName:'Test'},completed:()=>{}}));
    assert.match(html,new RegExp(`Step ${step+1} of 3`));assert.match(html,/aria-current="step"/);
    if(step===0){assert.match(html,/name="displayName"/);assert.doesNotMatch(html,/name="notifications"|name="lanAccess"/);}
    if(step===1){assert.match(html,/name="lanAccess"/);assert.match(html,/approve the device on both PCs/);assert.match(html,/paired encrypted connection/);assert.match(html,/without application-level disk encryption/);}
    if(step===2){assert.match(html,/name="notifications"/);assert.match(html,/Start messaging/);}
    assert.doesNotMatch(html,/type="email"|type="tel"|https:\/\/.*avatar/);
  }
});
