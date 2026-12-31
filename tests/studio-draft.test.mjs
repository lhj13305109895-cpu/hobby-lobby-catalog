import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chooseDraftLayout, draftArtworkKey, draftLayoutKey, normalizeDraftState } from '../src/studio-draft.ts';

const layout = {capacity:'2.0',setPot:null,pairMode:'319',groupCount:2,activePotIndex:0,rotationTargetIndex:1};
const settings = [{scaleX:1.17,scaleY:.89,offsetX:.1,offsetY:-.2,rotation:21}, ...Array.from({length:3},()=>({scaleX:1,scaleY:1,offsetX:0,offsetY:0,rotation:0}))];
const state = {
  version:1,layout,settings:{'2.0':settings},
  heights:{'2.0':[200,235,235,235]},
  palettes:{'2.0':{bodyColor:'#ffeec2',lidColor:'#29292b'}},
  directions:{'1.6':[0,0,0,0],'2.0':[110,0,0,0]},
  finish:'gloss',steelBodies:{'2.0':true},tallTrim:null,tallPart:'lid',
  view:{layout:draftLayoutKey(layout),position:[1,2,6],target:[0,0,0]},
};
test('saved mixed pair and independent artwork transform, finish, colour, direction and view survive serialization',()=>{
  assert.deepEqual(normalizeDraftState(JSON.parse(JSON.stringify(state))),state);
});
test('explicit catalogue model link overrides saved layout, plain studio restores it',()=>{
  assert.deepEqual(chooseDraftLayout(layout,'1.6',null,false),layout);
  assert.deepEqual(chooseDraftLayout(layout,'2.0',null,true),layout);
  assert.deepEqual(chooseDraftLayout(layout,'1.2',null,true),{capacity:'1.2',setPot:null,pairMode:'none',groupCount:1,activePotIndex:0,rotationTargetIndex:0});
});
test('kit can restore selected second cup, without conflating the two cup artwork keys',()=>{
  const kit={...layout,capacity:'cup62',setPot:'1.2',pairMode:'none',groupCount:1,activePotIndex:1,rotationTargetIndex:2};
  const normalized=normalizeDraftState({...state,layout:kit});
  assert.deepEqual(normalized.layout,kit);
  assert.deepEqual(chooseDraftLayout(kit,'1.2','1.2',true),kit);
  assert.notEqual(draftArtworkKey('cup62',0),draftArtworkKey('cup62',1));
  assert.notEqual(draftArtworkKey('1.2',0),draftArtworkKey('145',0));
});
test('invalid stale metadata safely falls back or normalizes impossible slots',()=>{
  assert.equal(normalizeDraftState(null),null);
  assert.equal(normalizeDraftState({version:99,layout}),null);
  assert.equal(normalizeDraftState({...state,layout:{...layout,capacity:'bad'}}),null);
  const normalized=normalizeDraftState({...state,layout:{...layout,capacity:'tall',groupCount:999,activePotIndex:999},palettes:{tall:{bodyColor:'bad',lidColor:'#ffffff'}},view:{layout:'x',target:[0,0,0],position:[0,0,0]}});
  assert.equal(normalized.layout.pairMode,'none');
  assert.equal(normalized.layout.groupCount,4);
  assert.equal(normalized.layout.activePotIndex,3);
  assert.equal(normalized.palettes.tall,undefined);
  assert.equal(normalized.view,undefined);
});
test('Studio reads the manifest before the renderer, restores visible slots, saves original blob and flushes before exports',()=>{
  const text=readFileSync(new URL('../src/PatternStudio.tsx',import.meta.url),'utf8');
  assert.match(text,/readStudioDraft\(\)\.then/);
  assert.match(text,/await Promise\.all\(targets\.map\(target => restoreStoredArtwork/);
  assert.match(text,/blob: artworkFile, name: file\.name/);
  assert.match(text,/trackDraftWrite\(removeStudioArtwork\(capacity, activePotIndex\)\)/);
  for(const name of ['exportImage','exportVideo']) {
    const block=text.slice(text.indexOf('const '+name+' = async'),text.indexOf('const '+name+' = async')+700);
    assert.match(block,/await flushDraft\(\)/);
  }
  assert.match(text,/const exportSize = 3200/);
});
