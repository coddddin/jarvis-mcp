'use strict';
// The assistant's orbit view. Every labelled node comes from capability metadata or a recorded turn.
(() => {
  function create({space, canvas, labels, detail, toggle, close, orb, onOpen, onClose}) {
    const ctx = canvas.getContext('2d');
    if (!ctx || !window.JarvisActivityGraph) return {setMetadata() {}, setTurn() {}, close() {}, isOpen: () => false};
    let metadata = null, turn = null, graph = {nodes: [], edges: []};
    let open = false, yaw = 0, pitch = -.12, zoom = 1, frame = 0, drag = null, pinch = 0;
    let selected = null, lastFrame = 0, pulse = 0;
    const pointers = new Map();
    const buttons = new Map();
    let renderedIds = '';
    const stateLabel = {available: '실행 가능', registered: '사용 승인됨 · 연결 미확인', used: '사용 기록', active: '지금 사용 중', failed: '호출 실패'};
    const kindLabel = {core: '본체', service: '서비스', mcp: 'MCP', plugin: '플러그인', skill: '스킬', tool: '도구', file: '파일'};
    const nameOf = node => node.kind === 'file' ? (node.action === 'saved' ? '저장한 파일'
      : node.action === 'passed' ? '도구에 전달한 경로' : '참고한 파일') : kindLabel[node.kind];
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const hash = id => [...id].reduce((value, char) => (Math.imul(value, 31) + char.charCodeAt(0)) | 0, 7) >>> 0;
    const position = node => {
      if (node.kind === 'core') return [0, 0, 0];
      const angle = hash(node.id) / 4294967296 * Math.PI * 2;
      const elevation = (hash([...node.id].reverse().join('')) / 4294967296 - .5) * 1.7;
      const radius = node.kind === 'file' ? 3.7 : node.kind === 'tool' ? 3.1 : 2.15;
      const ring = Math.sqrt(1 - elevation * elevation);
      return [Math.cos(angle) * ring * radius, elevation * radius, Math.sin(angle) * ring * radius];
    };
    function showDetail() {
      for (const [id, button] of buttons) button.dataset.selected = id === selected ? 'true' : 'false';
      const node = graph.nodes.find(item => item.id === selected);
      if (!node) {detail.hidden = true; return;}
      const provider = graph.edges.find(edge => edge.to === node.id && edge.kind === 'provides');
      const parent = provider && graph.nodes.find(item => item.id === provider.from);
      const called = graph.edges.some(edge => edge.to === node.id && edge.kind === 'called');
      const fileEdge = node.kind === 'file' && graph.edges.find(edge => edge.to === node.id &&
        ['source', 'saved', 'passed'].includes(edge.kind));
      const fileTool = fileEdge && graph.nodes.find(item => item.id === fileEdge.from && item.kind === 'tool');
      detail.textContent = [nameOf(node) + ' · ' + node.label, stateLabel[node.state],
        parent && parent.label + '에서 제공', called && (node.state === 'active' ? '자비스가 지금 호출 중' : '이 대화에서 호출함'),
        fileTool && fileTool.label + (node.action === 'saved' ? '가 저장함'
          : node.action === 'passed' ? '에 경로를 전달함 · 실제 읽기 여부 미확인' : '가 참고함'),
        node.kind === 'file' && !fileTool && '대화의 참고 출처에 기록됨'].filter(Boolean).join(' · ');
      detail.hidden = false;
    }
    function rebuild() {
      graph = window.JarvisActivityGraph.build(metadata, turn);
      graph.nodes.forEach(node => {node.p = position(node);});
      const next = new Set(graph.nodes.map(node => node.id));
      for (const id of buttons.keys()) if (!next.has(id)) buttons.delete(id);
      const elements = graph.nodes.map(node => {
        let button = buttons.get(node.id);
        if (!button) {
          button = document.createElement('button');
          button.type = 'button'; button.className = 'activity-label';
          button.addEventListener('click', () => {selected = node.id; showDetail();});
          buttons.set(node.id, button);
        }
        button.dataset.kind = node.kind; button.dataset.state = node.state;
        button.dataset.label = node.label;
        button.dataset.selected = node.id === selected ? 'true' : 'false';
        button.textContent = node.label;
        button.setAttribute('aria-label', nameOf(node) + ' ' + node.label + ', ' + stateLabel[node.state]);
        node.element = button;
        return button;
      });
      const ids = JSON.stringify(graph.nodes.map(node => node.id));
      if (ids !== renderedIds) {labels.replaceChildren(...elements); renderedIds = ids;}
      if (selected && !graph.nodes.some(node => node.id === selected)) {selected = null; detail.hidden = true;}
      else if (selected) showDetail();
      if (open) draw();
    }
    function project(node, width, height) {
      const [x, y, z] = node.p;
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const rx = x * cy + z * sy, rz = -x * sy + z * cy;
      const ry = y * cp - rz * sp, depth = y * sp + rz * cp;
      const perspective = 5 / (5 - depth * .35);
      const unit = Math.min(width, height) * .105 * zoom * perspective;
      return [width / 2 + rx * unit, height / 2 - ry * unit, perspective];
    }
    function draw() {
      if (!open) return;
      const width = space.clientWidth, height = space.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (!width || !height) return;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, width, height);
      const gas = ctx.createRadialGradient(width * .47, height * .45, 8, width * .5, height * .5, Math.max(width, height) * .6);
      gas.addColorStop(0, '#76348d88'); gas.addColorStop(.3, '#2756a144'); gas.addColorStop(.65, '#0f716644'); gas.addColorStop(1, '#03061100');
      ctx.fillStyle = gas; ctx.fillRect(0, 0, width, height);
      // Layered, depth-projected gas is decorative. It never stands in for a service or an observed action.
      const lobes = [[-1.2, .45, -.3], [1.25, .15, .35], [.1, -.75, -.5]];
      const colors = ['#e84b91', '#45cfe2', '#ad72ff'];
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 360; i++) {
        const seed = hash('cloud:' + i), lobe = i % lobes.length;
        const angle = i * 2.399963, radius = Math.sqrt((seed % 1000) / 1000);
        const center = lobes[lobe];
        const p = project({p: [center[0] + Math.cos(angle) * radius * 1.8,
          center[1] + Math.sin(angle) * radius * 1.1,
          center[2] + Math.sin(angle * 2.3) * radius * .8]}, width, height);
        ctx.beginPath(); ctx.arc(p[0], p[1], (5 + seed % 14) * p[2] * zoom, 0, Math.PI * 2);
        ctx.fillStyle = colors[lobe]; ctx.globalAlpha = .08 + (seed % 5) * .015; ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 170; i++) {
        const seed = hash('star:' + i), x = seed % width, y = Math.floor(seed / 997) % height;
        ctx.fillStyle = i % 6 ? '#92b3eb55' : '#e0cbff99'; ctx.fillRect(x, y, i % 8 ? 1 : 2, i % 8 ? 1 : 2);
      }
      const points = new Map(graph.nodes.map(node => [node.id, project(node, width, height)]));
      const nodeById = new Map(graph.nodes.map(node => [node.id, node]));
      pulse = (pulse + (reduced ? 0 : .025)) % 1;
      for (const edge of graph.edges) {
        const a = points.get(edge.from), b = points.get(edge.to);
        if (!a || !b) continue;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        ctx.strokeStyle = edge.kind === 'called' ? (nodeById.get(edge.to)?.state === 'failed' ? '#ff6f87aa' : '#ffe28aaa')
          : ['source', 'saved', 'passed'].includes(edge.kind) ? '#ffb56b99' : '#80d8ff55';
        ctx.lineWidth = edge.kind === 'called' ? 2 : 1; ctx.stroke();
        if (edge.kind === 'called' && nodeById.get(edge.to)?.state === 'active') {
          ctx.beginPath(); ctx.arc(a[0] + (b[0] - a[0]) * (reduced ? .5 : pulse),
            a[1] + (b[1] - a[1]) * (reduced ? .5 : pulse), 5, 0, Math.PI * 2);
          ctx.fillStyle = '#ffe28a'; ctx.shadowColor = '#ffe28a'; ctx.shadowBlur = 22;
          ctx.fill(); ctx.shadowBlur = 0;
        }
      }
      for (const node of graph.nodes) {
        const p = points.get(node.id), radius = (node.kind === 'core' ? 12 : node.state === 'active' ? 8 : 5) * p[2];
        ctx.beginPath(); ctx.arc(p[0], p[1], radius, 0, Math.PI * 2);
        ctx.fillStyle = node.state === 'active' ? '#ffe28a' : node.state === 'failed' ? '#ff6f87' : node.kind === 'file' ? '#ffb56b'
          : node.kind === 'mcp' ? '#6ce8bf' : node.kind === 'plugin' ? '#d393ff'
          : node.kind === 'skill' ? '#ff799a' : '#79bfff';
        ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 22; ctx.fill(); ctx.shadowBlur = 0;
        node.element.style.left = p[0] + 'px'; node.element.style.top = p[1] + 'px';
      }
    }
    function openSpace() {
      if (open) return;
      open = true; zoom = 1; space.hidden = false; toggle.setAttribute('aria-expanded', 'true');
      rebuild(); close.focus();
      onOpen?.();
      const tick = time => {
        if (!open) return;
        if (!document.hidden && time - lastFrame >= 40) {
          lastFrame = time;
          if (!pointers.size && !selected) yaw += .002;
          draw();
        }
        frame = requestAnimationFrame(tick);
      };
      draw();
      if (!reduced) frame = requestAnimationFrame(tick);
    }
    function closeSpace() {
      if (!open) return;
      open = false; cancelAnimationFrame(frame); space.hidden = true;
      selected = null; detail.hidden = true; drag = null; pinch = 0; pointers.clear();
      toggle.setAttribute('aria-expanded', 'false'); toggle.focus();
      onClose?.();
    }
    toggle.addEventListener('click', () => open ? closeSpace() : openSpace());
    close.addEventListener('click', closeSpace);
    orb.addEventListener('wheel', event => {if (event.deltaY < 0) {event.preventDefault(); openSpace();}}, {passive: false});
    function adjustZoom(change) {
      zoom = Math.max(.35, Math.min(1.9, zoom + change));
      if (zoom <= .35 && change < 0) closeSpace(); else draw();
    }
    space.addEventListener('wheel', event => {
      event.preventDefault(); adjustZoom(-Math.sign(event.deltaY) * .18);
    }, {passive: false});
    const distance = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };
    canvas.addEventListener('pointerdown', event => {
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
      if (pointers.size === 1) drag = [event.clientX, event.clientY];
      else {drag = null; pinch = distance();}
      canvas.setPointerCapture?.(event.pointerId);
    });
    canvas.addEventListener('pointermove', event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
      if (pointers.size >= 2) {
        const next = distance();
        if (pinch) adjustZoom((next - pinch) * .003);
        if (!open) return;
        pinch = next;
        return;
      }
      if (!drag) drag = [event.clientX, event.clientY];
      yaw += (event.clientX - drag[0]) * .006; pitch = Math.max(-1.1, Math.min(1.1, pitch + (event.clientY - drag[1]) * .006));
      drag = [event.clientX, event.clientY]; draw();
    });
    const endPointer = event => {
      pointers.delete(event.pointerId);
      drag = pointers.size === 1 ? [...pointers.values()][0] : null;
      if (pointers.size < 2) pinch = 0;
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    window.addEventListener('resize', draw);
    document.addEventListener('keydown', event => {
      if (!open) return;
      if (event.key === 'Escape') {closeSpace(); return;}
      if (['+', '=', '-', '_'].includes(event.key)) {
        event.preventDefault(); adjustZoom(['+', '='].includes(event.key) ? .18 : -.18);
      } else if (event.key.startsWith('Arrow')) {
        event.preventDefault();
        if (event.key === 'ArrowLeft') yaw -= .12;
        if (event.key === 'ArrowRight') yaw += .12;
        if (event.key === 'ArrowUp') pitch = Math.max(-1.1, pitch - .12);
        if (event.key === 'ArrowDown') pitch = Math.min(1.1, pitch + .12);
        draw();
      }
    });
    return {setMetadata(value) {metadata = value; if (open) rebuild();},
      setTurn(value) {turn = value; if (open) rebuild();},
      close: closeSpace, isOpen: () => open};
  }
  window.JarvisActivitySpace = {create};
})();
