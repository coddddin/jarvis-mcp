'use strict';
// A graph of capabilities the running server advertises and actions this conversation actually recorded.
// Names and source paths are structured fields; tool trace detail and model output never become graph nodes.
(() => {
  const safe = value => typeof value === 'string' && value.length > 0 && value.length <= 160 ? value : null;
  const safePath = value => typeof value === 'string' && value.length > 0 && value.length <= 512 ? value : null;
  function build(metadata, turn) {
    const nodes = [{id: 'jarvis', kind: 'core', label: 'JARVIS', state: 'available'}], edges = [];
    const byId = new Map(nodes.map(node => [node.id, node]));
    const add = node => {if (!byId.has(node.id)) {nodes.push(node); byId.set(node.id, node);}};
    const link = (from, to, kind) => {if (!edges.some(edge => edge.from === from && edge.to === to && edge.kind === kind)) edges.push({from, to, kind});};
    const capabilities = Array.isArray(metadata?.capabilities) ? metadata.capabilities : [];
    for (const item of capabilities) {
      const id = safe(item?.id), label = safe(item?.label);
      if (!id || !label || !['service', 'mcp', 'plugin', 'skill'].includes(item.kind)) continue;
      const serviceId = item.kind + ':' + id;
      add({id: serviceId, kind: item.kind, label, state: item.kind === 'mcp' ? 'registered' : 'available'});
      link('jarvis', serviceId, 'available');
      for (const name of Array.isArray(item.tools) ? item.tools : []) {
        if (!safe(name)) continue;
        const toolId = 'tool:' + (item.kind === 'mcp' ? 'mcp:' + id + '/' : '') + name;
        add({id: toolId, kind: 'tool', label: name, state: item.kind === 'mcp' ? 'registered' : 'available'});
        link(serviceId, toolId, 'provides');
      }
    }
    const active = turn?.status === 'pending' && ['tool', 'web'].includes(turn.progress?.kind)
      ? safe(turn.progress.tool) : null;
    const called = Array.isArray(turn?.tools) ? turn.tools : [];
    const recent = turn?.status === 'pending' && ['tool', 'web'].includes(turn.progress?.kind)
      && Array.isArray(turn.progress.calls) ? turn.progress.calls : [];
    const noteSearch = called.some(tool => tool?.name === 'search_obsidian_vault' && tool.status === 'ok');
    for (const name of [...called.map(tool => tool?.name), ...recent, active].filter(safe)) {
      const id = 'tool:' + name;
      add({id, kind: 'tool', label: name, state: 'available'});
      byId.get(id).state = name === active ? 'active' : 'used';
      link('jarvis', id, 'called');
    }
    for (const source of Array.isArray(turn?.sources) ? turn.sources : []) {
      const path = safePath(source?.path);
      if (!path) continue;
      const id = 'file:' + path;
      add({id, kind: 'file', label: path, state: 'used'});
      link(noteSearch ? 'tool:search_obsidian_vault' : 'jarvis', id, 'source');
    }
    for (const tool of called) {
      const name = safe(tool?.name);
      if (!name) continue;
      for (const file of Array.isArray(tool.files) ? tool.files : []) {
        const path = safePath(file?.path);
        if (!path || !['saved', 'passed'].includes(file?.action)) continue;
        const id = 'file:' + path;
        add({id, kind: 'file', label: path, state: 'used', action: file.action});
        link('tool:' + name, id, file.action);
      }
    }
    return {nodes, edges};
  }
  window.JarvisActivityGraph = {build};
})();
