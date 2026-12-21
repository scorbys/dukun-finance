// Relasi hanya dari mention yang benar-benar disediakan API; akun lintas platform tidak disatukan.
export function socialNetwork(posts, limit = 2000) {
  const nodes = new Map(), edges = new Map();
  const id = (platform, author) => `${platform}:${String(author).replace(/^@/, '').toLowerCase()}`;
  const add = (platform, author) => {
    if (!author) return null;
    const key = id(platform, author);
    if (!nodes.has(key) && nodes.size < limit) nodes.set(key, { id: key, author, platform, posts: 0, engagement: 0, degree: 0 });
    return nodes.get(key) || null;
  };
  for (const p of posts) {
    const source = add(p.platform, p.author); if (!source) continue;
    if (p.accountType === 'media') source.accountType = 'media';
    source.posts++; source.engagement += Number(p.engagement) || 0;
    for (const [author, type] of [...(p.mentions || []).map(name => [name, 'mention']), ...(p.replyTo ? [[p.replyTo, 'reply']] : [])]) {
      const target = add(p.platform, author); if (!target || target.id === source.id) continue;
      const key = `${source.id}\0${target.id}\0${type}`; const edge = edges.get(key) || { source: source.id, target: target.id, type, count: 0 };
      edge.count++; edges.set(key, edge);
    }
    for (const relation of p.relations || []) {
      const actor = add(p.platform, relation.author); if (!actor || actor.id === source.id) continue;
      const key = `${actor.id}\0${source.id}\0${relation.type}`;
      const edge = edges.get(key) || { source: actor.id, target: source.id, type: relation.type, count: 0 };
      edge.count++; edges.set(key, edge);
    }
  }
  const adjacency = new Map([...nodes.keys()].map(key => [key, new Map()]));
  for (const edge of edges.values()) {
    nodes.get(edge.source).degree++; nodes.get(edge.target).degree++;
    adjacency.get(edge.source).set(edge.target, edge.count); adjacency.get(edge.target).set(edge.source, edge.count);
  }
  // Label propagation deterministik; akun tanpa relasi tidak dianggap komunitas bersama.
  const labels = new Map([...nodes.keys()].map(key => [key,key]));
  for (let round = 0; round < 12; round++) {
    let changed = false;
    for (const key of [...nodes.keys()].sort()) {
      const scores = new Map();
      for (const [other, count] of adjacency.get(key)) scores.set(labels.get(other), (scores.get(labels.get(other)) || 0) + count);
      const best = [...scores].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]))[0]?.[0];
      if (best && best !== labels.get(key)) { labels.set(key,best); changed = true; }
    }
    if (!changed) break;
  }
  return { nodes: [...nodes.values()].map(node => ({ ...node, accountType: node.accountType || (node.posts ? 'warga' : 'unknown'), community: labels.get(node.id) })), edges: [...edges.values()], truncated: nodes.size >= limit, method: 'relasi API; label propagation; degree' };
}
