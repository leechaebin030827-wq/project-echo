import test from 'node:test';
import assert from 'node:assert/strict';
import { EchoProximityCaption } from '../src/ui/EchoProximityCaption.js';
import { EXPERIENCE_STATES } from '../src/config.js';
function fixture() {
  const ko = { textContent: '' }, local = { textContent: '' };
  const element = { querySelector: selector => selector.endsWith('korean') ? ko : local, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {} };
  const controller = { world: {}, state: EXPERIENCE_STATES.ECHO_ORBIT, echoCenter: {}, proximityThreshold: 10 };
  return { caption: new EchoProximityCaption(element, { position: { distanceTo: () => 1 } }, controller), ko };
}
test('clearing a travel caption does not replace the text during its fade', () => {
  const { caption, ko } = fixture();
  caption.showOverride('다른 좌표로 이동합니다', 'Moving');
  caption.clearOverride();
  assert.equal(ko.textContent, '다른 좌표로 이동합니다');
  caption.setWorldMode('hamina');
  assert.equal(ko.textContent, '다른 좌표로 이동합니다');
  caption.update({ suppressDefault: true });
  assert.equal(caption.visible, false);
  caption.update();
  assert.equal(caption.visible, true);
  assert.notEqual(ko.textContent, '다른 좌표로 이동합니다');
});
test('explicit narration stays visible while automatic captions are suppressed', () => {
  const { caption, ko } = fixture();
  caption.showOverride('이동 안내');
  caption.update({ suppressDefault: true });
  assert.equal(caption.visible, true);
  assert.equal(ko.textContent, '이동 안내');
});
