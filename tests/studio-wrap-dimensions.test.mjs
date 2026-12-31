import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STUDIO_WRAP_SIZES, inferWrapHeightAtWidth } from '../src/studio-wrap-dimensions.ts';

test('319 and 318 use four separate factory artwork sizes without altering their scan dimensions',()=>{
  assert.deepEqual(STUDIO_WRAP_SIZES,{
    "1.6":{width:365.99,height:183}, "2.0":{width:365.37,height:235},
    "1.2":{width:454.27,height:91}, "145":{width:454,height:145},
  });
});
test('actual 319 2L floral wrap (4585×2949) and 318 2L Mongolia wrap (10896×3480) fit full physical height',()=>{
  const a=STUDIO_WRAP_SIZES['2.0'], b=STUDIO_WRAP_SIZES['145'];
  assert.equal(inferWrapHeightAtWidth(a.width,a.height,4585,2949),235);
  assert.equal(inferWrapHeightAtWidth(b.width,b.height,10896,3480),145);
  // Short artwork retains the same aspect at the corrected 365.37 mm width.
  assert.equal(inferWrapHeightAtWidth(a.width,a.height,36537,15000),150);
  assert.equal(inferWrapHeightAtWidth(b.width,b.height,45400,10000),100);
});
test('model cards, inferred artwork height and template use corrected width, full UVs and image resolution stay intact',()=>{
  const s=readFileSync(new URL('../src/PatternStudio.tsx',import.meta.url),'utf8');
  assert.match(s,/319 2\.0L<\/strong><small>\{TWO_LITER_WRAP_WIDTH_MM\} × \{TWO_LITER_WRAP_HEIGHT_MM\}/);
  assert.match(s,/318 2\.0L<\/strong><small>\{NEW_POT_WRAP_WIDTH_MM\} × \{NEW_POT_WRAP_HEIGHT_MM\}/);
  assert.match(s,/isTwoLiter \? TWO_LITER_WRAP_WIDTH_MM : WRAP_WIDTH_MM/);
  assert.match(s,/capacity === "2\.0" \? TWO_LITER_WRAP_WIDTH_MM : WRAP_WIDTH_MM/);
  assert.match(s,/canvas\.width = Math\.round\(wrapWidthMm \* 4\)/);
  assert.match(s,/const exportSize = 3200/);
});
