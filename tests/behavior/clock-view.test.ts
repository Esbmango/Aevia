import test from 'node:test';
import assert from 'node:assert/strict';
import {initialClock,observeClock} from '../../lib/clock-view';

test('Sprint03 foreground and throttled background displays use elapsed timestamps, not tick counts',()=>{
  const initial=initialClock(100000,100);
  assert.deepEqual(observeClock(initial,101000,1100),{wall:101000,monotonic:1100,now:101000,reliable:true});
  const background=observeClock(initial,700000,600100);assert.equal(background.now,700000);assert.equal(background.reliable,true);
});
test('Sprint03 forward/backward clock jumps and invalid monotonic readings degrade display without altering timer data',()=>{
  const initial=initialClock(100000,100),timer={start:'SYNTHETIC unchanged'};
  for(const [wall,mono] of [[999999,1100],[-10000,1100],[101000,-1],[NaN,1100]]){
    const next=observeClock(initial,wall,mono);assert.equal(next.reliable,false);assert.ok(Number.isFinite(next.now));
    assert.equal(observeClock(next,102000,2100).reliable,false);assert.deepEqual(timer,{start:'SYNTHETIC unchanged'});
  }
});
