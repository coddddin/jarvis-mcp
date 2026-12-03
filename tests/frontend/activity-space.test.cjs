const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function element() {
  return {hidden: false, handlers: {}, dataset: {}, style: {}, children: [],
    addEventListener(name, handler) {this.handlers[name] = handler;},
    setAttribute(name, value) {this[name] = value;},
    replaceChildren(...children) {this.children = children;},
    focus() {}, setPointerCapture() {}};
}
test('zoom opens recorded nodes, turning and zooming back restores the orb', () => {
  const ctx = {setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
    stroke() {}, arc() {}, fill() {}, createRadialGradient() {return {addColorStop() {}};}};
  const space = Object.assign(element(), {hidden: true, clientWidth: 800, clientHeight: 600});
  const canvas = Object.assign(element(), {getContext: () => ctx});
  const labels = element(), detail = element(), toggle = element(), close = element(), orb = element();
  detail.hidden = true;
  const documentHandlers = {};
  const context = {window: {devicePixelRatio: 1, matchMedia: () => ({matches: true}), addEventListener() {}},
    document: {createElement: element, addEventListener(name, handler) {documentHandlers[name] = handler;}},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {}};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('frontend/assistant/activity-graph.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('frontend/assistant/activity-space.js', 'utf8'), context);
  const view = context.window.JarvisActivitySpace.create({space, canvas, labels, detail, toggle, close, orb});
  view.setMetadata({capabilities: [{id: 'drive', label: 'Drive', kind: 'mcp', tools: ['search']}]});
  view.setTurn({status: 'pending', progress: {kind: 'tool', tool: 'mcp:drive/search'}});
  assert.equal(labels.children.length, 0);
  orb.handlers.wheel({deltaY: -1, preventDefault() {}});
  assert.equal(space.hidden, false);
  assert.deepEqual(labels.children.map(node => node.textContent), ['JARVIS', 'Drive', 'search']);
  assert.equal(labels.children[2].dataset.state, 'active');
  const toolButton = labels.children[2];
  labels.children[2].handlers.click();
  assert.equal(detail.hidden, false);
  assert.equal(labels.children[2].dataset.selected, 'true');
  assert.equal(labels.children[2].dataset.label, 'search');
  assert.match(detail.textContent, /지금 사용 중/);
  assert.match(detail.textContent, /Drive에서 제공/);
  view.setTurn({status: 'completed', tools: [{name: 'mcp:drive/search'}]});
  assert.equal(labels.children[2], toolButton);
  assert.match(detail.textContent, /이 대화에서 호출함/);
  const priorPosition = [labels.children[1].style.left, labels.children[1].style.top];
  view.setMetadata({capabilities: [
    {id: 'drive', label: 'Drive', kind: 'mcp', tools: ['search']},
    {id: 'vault', label: 'Vault', kind: 'plugin', tools: ['read_note']}]});
  assert.deepEqual([labels.children[1].style.left, labels.children[1].style.top], priorPosition);
  canvas.handlers.pointerdown({clientX: 10, clientY: 10, pointerId: 1});
  canvas.handlers.pointermove({clientX: 40, clientY: 25, pointerId: 1});
  for (let i = 0; i < 4; i++) space.handlers.wheel({deltaY: 1, preventDefault() {}});
  assert.equal(space.hidden, true);
  assert.equal(detail.hidden, true);
  assert.equal(toggle['aria-expanded'], 'false');
  orb.handlers.wheel({deltaY: -1, preventDefault() {}});
  space.handlers.wheel({deltaY: 1, preventDefault() {}});
  assert.equal(space.hidden, false);
  const beforeKeyTurn = labels.children[1].style.left;
  documentHandlers.keydown({key: 'ArrowRight', preventDefault() {}});
  assert.notEqual(labels.children[1].style.left, beforeKeyTurn);
  for (let i = 0; i < 4; i++) documentHandlers.keydown({key: '-', preventDefault() {}});
  assert.equal(space.hidden, true);
  orb.handlers.wheel({deltaY: -1, preventDefault() {}});
  canvas.handlers.pointerdown({clientX: 0, clientY: 0, pointerId: 1});
  canvas.handlers.pointerdown({clientX: 300, clientY: 0, pointerId: 2});
  canvas.handlers.pointermove({clientX: 70, clientY: 0, pointerId: 2});
  assert.equal(space.hidden, true);
});
