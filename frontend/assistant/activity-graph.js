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
    const inProgressFiles = turn?.status === 'pending' && Array.isArray(turn.progress?.files)
      ? turn.progress.files : [];
    const noteSearch = called.some(tool => tool?.name === 'search_obsidian_vault' && tool.status === 'ok');
    const failed = new Set();
    for (const tool of called) {
      if (!safe(tool?.name)) continue;
      if (['error', 'failed'].includes(tool.status)) failed.add(tool.name); else failed.delete(tool.name);
    }
    if (turn?.status === 'pending' && Array.isArray(turn.progress?.failed))
      for (const name of turn.progress.failed) if (safe(name)) failed.add(name);
    for (const name of [...called.map(tool => tool?.name), ...recent,
      ...inProgressFiles.map(file => file?.tool), active].filter(safe)) {
      const id = 'tool:' + name;
      add({id, kind: 'tool', label: name, state: 'available'});
      byId.get(id).state = name === active ? 'active' : failed.has(name) ? 'failed' : 'used';
      link('jarvis', id, 'called');
    }
    for (const source of Array.isArray(turn?.sources) ? turn.sources : []) {
      const path = safePath(source?.path);
      if (!path) continue;
      const id = 'file:' + path;
      add({id, kind: 'file', label: path, state: 'used'});
      link(noteSearch ? 'tool:search_obsidian_vault' : 'jarvis', id, 'source');
    }
    const fileRecords = [...called.flatMap(tool => (Array.isArray(tool?.files) ? tool.files : [])
      .map(file => ({...file, tool: tool.name}))), ...inProgressFiles];
    for (const file of fileRecords) {
      const name = safe(file?.tool);
      if (!name) continue;
      const path = safePath(file?.path);
      if (!path || !['saved', 'passed'].includes(file?.action)) continue;
      const id = 'file:' + path;
      add({id, kind: 'file', label: path, state: 'used', action: file.action});
      link('tool:' + name, id, file.action);
    }
    return {nodes, edges};
  }
  window.JarvisActivityGraph = {build};
})();
