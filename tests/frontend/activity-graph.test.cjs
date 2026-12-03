const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = {window: {}};
vm.runInNewContext(fs.readFileSync('frontend/assistant/activity-graph.js', 'utf8'), context);
const build = (metadata, turn) => JSON.parse(JSON.stringify(context.window.JarvisActivityGraph.build(metadata, turn)));

test('approved inventory becomes available nodes; actual calls and files are distinct', () => {
  const graph = build({capabilities: [{id: 'drive', label: 'Drive', kind: 'mcp', tools: ['search']}]},
    {status: 'pending', progress: {kind: 'tool', tool: 'mcp:drive/search'}, tools: [], sources: []});
  assert.equal(graph.nodes.find(node => node.id === 'service:drive').state, 'available');
  assert.equal(graph.nodes.find(node => node.id === 'tool:mcp:drive/search').state, 'active');
  assert.ok(graph.edges.some(edge => edge.from === 'service:drive' && edge.to === 'tool:mcp:drive/search'));
  assert.equal(graph.nodes.some(node => node.kind === 'file'), false);
});

test('only recorded source paths become file nodes; trace detail never enters the graph', () => {
  const graph = build({capabilities: []}, {status: 'completed',
    tools: [{name: 'search_obsidian_vault', status: 'ok', detail: 'private excerpt'}],
    sources: [{path: 'JARVIS-Vault/meeting.md'}]});
  assert.equal(graph.nodes.find(node => node.id === 'file:JARVIS-Vault/meeting.md').state, 'used');
  assert.equal(JSON.stringify(graph).includes('private excerpt'), false);
  assert.equal(graph.nodes.some(node => node.kind === 'plugin' || node.kind === 'skill'), false);
});
