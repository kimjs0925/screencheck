import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canSignal,focusDuration} from '../apps/server/src/policy.js';
test('학생 영상은 같은 방의 교사와 승인 후에만 연결된다',()=>{const s={role:'student',roomId:'A',id:'s'},t={role:'teacher',roomId:'A',id:'t'};assert.equal(canSignal(s,t,new Set(['s'])),true);assert.equal(canSignal(t,s,new Set(['s'])),true);assert.equal(canSignal(s,t,new Set()),false);assert.equal(canSignal(s,{...t,roomId:'B'},new Set(['s'])),false);assert.equal(canSignal(s,{...s,id:'s2'},new Set(['s','s2'])),false);});
test('집중 안내는 15~180초이고 기본 60초',()=>{assert.equal(focusDuration(undefined),60000);assert.equal(focusDuration(-5),15000);assert.equal(focusDuration(999),180000);});
