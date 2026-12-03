const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = {window: {}};
vm.runInNewContext(fs.readFileSync('frontend/assistant/activity-graph.js', 'utf8'), context);
const build = (metadata, turn) => JSON.parse(JSON.stringify(context.window.JarvisActivityGraph.build(metadata, turn)));

test('approved inventory remains unverified until a call is observed', () => {
  const graph = build({capabilities: [{id: 'drive', label: 'Drive', kind: 'mcp', tools: ['search']}]},
    {status: 'pending', progress: {kind: 'tool', tool: 'mcp:drive/search'}, tools: [], sources: []});
  assert.equal(graph.nodes.find(node => node.id === 'mcp:drive').state, 'registered');
  assert.equal(graph.nodes.find(node => node.id === 'tool:mcp:drive/search').state, 'active');
  assert.ok(graph.edges.some(edge => edge.from === 'mcp:drive' && edge.to === 'tool:mcp:drive/search'));
  assert.equal(graph.nodes.some(node => node.kind === 'file'), false);
});

test('only recorded source paths become file nodes; trace detail never enters the graph', () => {
  const graph = build({capabilities: []}, {status: 'completed',
    tools: [{name: 'search_obsidian_vault', status: 'ok', detail: 'private excerpt'}],
    sources: [{path: 'JARVIS-Vault/meeting.md'}]});
  assert.equal(graph.nodes.find(node => node.id === 'file:JARVIS-Vault/meeting.md').state, 'used');
  assert.ok(graph.edges.some(edge => edge.from === 'tool:search_obsidian_vault' &&
    edge.to === 'file:JARVIS-Vault/meeting.md' && edge.kind === 'source'));
  assert.equal(JSON.stringify(graph).includes('private excerpt'), false);
  assert.equal(graph.nodes.some(node => node.kind === 'plugin' || node.kind === 'skill'), false);
});

test('runtime plugin categories become nodes, while absent skills remain absent', () => {
  const graph = build({capabilities: [{id: 'development', label: 'development', kind: 'plugin', tools: ['diagnose']}]}, null);
  assert.ok(graph.nodes.some(node => node.id === 'plugin:development'));
  assert.ok(graph.edges.some(edge => edge.from === 'plugin:development' && edge.to === 'tool:diagnose'));
  assert.equal(graph.nodes.some(node => node.kind === 'skill'), false);
});

test('a running web task shows its actual web tool', () => {
  const graph = build({capabilities: []}, {status: 'pending',
    progress: {kind: 'web', tool: 'read_public_web_page'}, tools: []});
  assert.equal(graph.nodes.find(node => node.id === 'tool:read_public_web_page').state, 'active');
  assert.ok(graph.edges.some(edge => edge.to === 'tool:read_public_web_page' && edge.kind === 'called'));
});

test('only a confirmed saved download links its tool to its file', () => {
  const graph = build({capabilities: []}, {status: 'completed', tools: [{name: 'web_download',
    files: [{path: 'C:/w/downloads/r.csv', action: 'saved'},
      {path: 'C:/w/quarantine/unsafe.csv', action: 'unscanned'}]}]});
  assert.equal(graph.nodes.find(node => node.id === 'file:C:/w/downloads/r.csv').action, 'saved');
  assert.ok(graph.edges.some(edge => edge.from === 'tool:web_download' &&
    edge.to === 'file:C:/w/downloads/r.csv' && edge.kind === 'saved'));
  assert.equal(graph.nodes.some(node => node.id === 'file:C:/w/quarantine/unsafe.csv'), false);
});

test('a guarded MCP path is linked as passed, without claiming a file read', () => {
  const graph = build(null, {tools: [{name: 'mcp:paths/open_binary', status: 'ok',
    files: [{path: 'C:/workspace/app.exe', action: 'passed'}]}]});
  assert.equal(graph.nodes.find(node => node.id === 'file:C:/workspace/app.exe').action, 'passed');
  assert.ok(graph.edges.some(edge => edge.from === 'tool:mcp:paths/open_binary' &&
    edge.to === 'file:C:/workspace/app.exe' && edge.kind === 'passed'));
});

test('file links appear while a multi-step task is still pending', () => {
  const graph = build(null, {status: 'pending', progress: {kind: 'tool', tool: '', calls: [],
    files: [{tool: 'mcp:paths/open_binary', path: 'C:/workspace/app.exe', action: 'passed'}]}});
  assert.ok(graph.edges.some(edge => edge.from === 'tool:mcp:paths/open_binary' &&
    edge.to === 'file:C:/workspace/app.exe' && edge.kind === 'passed'));
});

test('failed calls are not shown as successful use', () => {
  const pending = build(null, {status: 'pending', progress: {kind: 'tool', calls: ['mcp:demo/read'],
    failed: ['mcp:demo/read']}});
  assert.equal(pending.nodes.find(node => node.id === 'tool:mcp:demo/read').state, 'failed');
  const done = build(null, {status: 'completed', tools: [{name: 'mcp:demo/read', status: 'error'}]});
  assert.equal(done.nodes.find(node => node.id === 'tool:mcp:demo/read').state, 'failed');
});

test('completed calls stay visible while a multi-step task continues', () => {
  const graph = build({capabilities: []}, {status: 'pending', tools: [], progress: {
    kind: 'web', tool: 'read_public_web_page', calls: ['search_public_web']}});
  assert.equal(graph.nodes.find(node => node.id === 'tool:search_public_web').state, 'used');
  assert.equal(graph.nodes.find(node => node.id === 'tool:read_public_web_page').state, 'active');
});

test('long local file paths remain visible without accepting unbounded data', () => {
  const longPath = 'C:/workspace/' + 'a'.repeat(220) + '/note.md';
  const graph = build(null, {sources: [{path: longPath}, {path: 'b'.repeat(600)}]});
  assert.ok(graph.nodes.some(node => node.id === 'file:' + longPath));
  assert.equal(graph.nodes.filter(node => node.kind === 'file').length, 1);
});
