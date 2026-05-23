(function() {
  const data = window.SHOW_DATA;
  const container = document.getElementById('graph-3d-container');

  if (!data || !data.characters || data.characters.length === 0) {
    container.innerHTML = '<div class="empty-state"><p>该剧还没有添加角色</p></div>';
    return;
  }

  const chars = data.characters;
  const rels = data.relationships || [];

  // Proxy images through our server to avoid Baidu CDN Referer blocking
  function proxyUrl(url) {
    if (!url) return '';
    return '/api/proxy-image?url=' + encodeURIComponent(url);
  }

  // Relationship type colors
  const relColors = {
    friend: '#22c55e',
    enemy: '#ef4444',
    family: '#f59e0b',
    romantic: '#ec4899',
    rival: '#f97316',
    mentor: '#8b5cf6',
    neutral: '#9ca3af'
  };

  // ---- Sidebar ----
  const charList = document.getElementById('char-list');
  chars.forEach(c => {
    const div = document.createElement('div');
    div.className = 'char-item';
    div.dataset.charId = c.id;
    const imgHtml = c.actor_image_url
      ? `<img class="char-thumb" src="${escHtml(proxyUrl(c.actor_image_url))}" alt="" onerror="this.style.display='none'">`
      : `<span class="char-color-dot" style="background:${c.color}"></span>`;
    div.innerHTML =
      imgHtml +
      `<div class="char-item-info">` +
        `<div class="char-item-name">${escHtml(c.name)}</div>` +
        `<div class="char-item-actor">${escHtml(c.actor_name || '')}</div>` +
      `</div>`;
    div.addEventListener('click', () => openCharacterModal(c.id));
    charList.appendChild(div);
  });

  document.getElementById('char-search').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase();
    document.querySelectorAll('.char-item').forEach(item => {
      const name = item.querySelector('.char-item-name').textContent.toLowerCase();
      item.style.display = name.includes(q) ? '' : 'none';
    });
  });

  // ---- Build 3D graph data ----
  const nodeCount = chars.length;
  const sphereRadius = 200;
  const gData = { nodes: [], links: [] };

  // Position nodes on sphere using Fibonacci sphere algorithm
  chars.forEach((c, i) => {
    const phi = Math.acos(1 - 2 * (i + 0.5) / nodeCount);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    gData.nodes.push({
      id: 'char-' + c.id,
      name: c.name,
      characterId: c.id,
      actorName: c.actor_name || '',
      actorImageUrl: proxyUrl(c.actor_image_url),
      color: c.color || '#6366f1',
      importance: c.importance || 3,
      val: (c.importance || 3) * 4,
      x: sphereRadius * Math.cos(theta) * Math.sin(phi),
      y: sphereRadius * Math.sin(theta) * Math.sin(phi),
      z: sphereRadius * Math.cos(phi)
    });
  });

  // Build links
  const nodeLookup = {};
  gData.nodes.forEach(n => { nodeLookup[n.id] = n; });

  rels.forEach(r => {
    const srcId = 'char-' + r.source_character_id;
    const tgtId = 'char-' + r.target_character_id;
    const src = nodeLookup[srcId];
    const tgt = nodeLookup[tgtId];
    if (src && tgt) {
      gData.links.push({
        source: srcId,
        target: tgtId,
        type: r.relationship_type || 'neutral',
        label: r.label || '',
        weight: r.weight || 3
      });
    }
  });

  // ---- Pre-load actor image textures ----
  const textureLoader = new THREE.TextureLoader();
  textureLoader.setCrossOrigin('anonymous');  // Our proxy sends CORS headers
  const spriteTextures = {};   // nodeId -> THREE.Texture (loaded successfully)
  const failedImages = new Set();
  let pendingLoads = 0;

  gData.nodes.forEach(n => {
    if (n.actorImageUrl) {
      pendingLoads++;
      textureLoader.load(
        n.actorImageUrl,
        (texture) => {
          spriteTextures[n.id] = texture;
          pendingLoads--;
          if (pendingLoads === 0) onTexturesReady();
        },
        undefined, // onProgress
        () => {
          // onError - image failed to load (CORS, 404, etc.)
          failedImages.add(n.id);
          pendingLoads--;
          if (pendingLoads === 0) onTexturesReady();
        }
      );
    }
  });

  // If no images to load, start graph immediately
  if (pendingLoads === 0) {
    initGraph();
  }

  function onTexturesReady() {
    // Re-render nodes that have textures
    if (window._graph3d) {
      // Graph already initialized, refresh node objects
      window._graph3d.nodeThreeObject(nodeThreeObject);
    } else {
      initGraph();
    }
  }

  // ---- Node sprite/object factory ----
  function nodeThreeObject(n) {
    const texture = spriteTextures[n.id];
    if (texture) {
      const size = (n.importance || 3) * 5;
      // Create a circular sprite with the actor image
      const spriteMat = new THREE.SpriteMaterial({
        map: texture,
        color: 0xffffff,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.set(size, size, 1);

      // Add a colored ring around the sprite
      const ringGeo = new THREE.RingGeometry(size * 0.48, size * 0.5, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: n.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      sprite.add(ring);

      return sprite;
    }

    // Fallback: return null for default sphere rendering
    return null;
  }

  // ---- Initialize graph ----
  function initGraph() {
    const elemW = container.clientWidth || 800;
    const elemH = container.clientHeight || 600;

    const Graph = ForceGraph3D()
      (container)
      .width(elemW)
      .height(elemH)
      .backgroundColor('#0f0f23')
      .graphData(gData)
      // Node styling
      .nodeColor(n => n.color)
      .nodeVal(n => n.val)
      .nodeLabel(n => n.name)
      .nodeOpacity(0.9)
      .nodeResolution(16)
      .nodeThreeObject(nodeThreeObject)
      // Link styling
      .linkColor(l => relColors[l.type] || '#9ca3af')
      .linkWidth(l => (l.weight || 1) * 0.8)
      .linkOpacity(0.5)
      .linkDirectionalArrowLength(5)
      .linkDirectionalArrowRelPos(0.95)
      .linkCurvature(0.2)
      .linkLabel(l => l.label || '')
      // Camera
      .cameraPosition({ z: 550 })
      // No node dragging
      .enableNodeDrag(false)
      // Events
      .onNodeClick(node => {
        if (node && node.characterId) openCharacterModal(node.characterId);
      })
      .onNodeHover(node => {
        document.querySelectorAll('.char-item').forEach(item => {
          if (node) {
            item.classList.toggle('highlight', item.dataset.charId == node.characterId);
          } else {
            item.classList.remove('highlight');
          }
        });
      });

    // Configure OrbitControls for auto-rotate, zoom only, no pan
    function setupControls() {
      const ctrl = Graph.controls();
      if (ctrl) {
        ctrl.autoRotate = true;
        ctrl.autoRotateSpeed = 0.35;
        ctrl.enablePan = false;
        ctrl.enableZoom = true;
        ctrl.zoomSpeed = 1.0;
        ctrl.minDistance = 250;
        ctrl.maxDistance = 1200;
        ctrl.enableDamping = true;
        ctrl.dampingFactor = 0.08;
        console.log('3D orbit controls configured');
      } else {
        setTimeout(setupControls, 300);
      }
    }
    setTimeout(setupControls, 800);

    // Resize handler
    window.addEventListener('resize', () => {
      Graph.width(container.clientWidth);
      Graph.height(container.clientHeight);
    });

    // Expose API
    window._graph3d = Graph;
    window.highlightCharacter = function(charId) {
      const node = gData.nodes.find(n => n.characterId === charId);
      if (node && node.x !== undefined) {
        Graph.cameraPosition(
          { x: node.x * 1.8, y: node.y * 1.8, z: node.z * 1.8 },
          node,
          1200
        );
      }
    };

    console.log('3D Graph initialized:', gData.nodes.length, 'nodes,', gData.links.length, 'links,', Object.keys(spriteTextures).length, 'textures');
  }

  // Start graph immediately (textures may load later and update nodes)
  initGraph();

  function escHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
})();
