/**
 * Tiny in-memory stand-in for the Supabase client: just the query-builder calls
 * the school service uses (select/insert/update/delete/upsert, eq/in/gte/order/
 * limit/range, thenable) plus auth.admin. Not a general Supabase fake.
 */
let counter = 0;

function createFakeDb(seed = {}) {
  const tables = {};
  for (const [name, rows] of Object.entries(seed)) tables[name] = rows.map(r => ({ ...r }));
  const authUsers = new Map();
  const authLog = { created: [], deleted: [] };

  function table(name) {
    if (!tables[name]) tables[name] = [];
    return tables[name];
  }

  function from(name) {
    const q = { op: 'select', filters: [], patch: null, rows: null, orderBy: null, lim: null, wantRows: false };
    const matches = row => q.filters.every(f => f(row));
    const exec = () => {
      const t = table(name);
      if (q.op === 'insert') {
        const added = q.rows.map(r => ({ id: r.id || `${name}-${++counter}`, ...r }));
        t.push(...added);
        return { data: q.wantRows ? added.map(r => ({ ...r })) : null, error: null };
      }
      if (q.op === 'upsert') {
        for (const r of q.rows) {
          const key = q.conflict || [];
          const hit = key.length ? t.find(x => key.every(k => x[k] === r[k])) : null;
          if (hit) Object.assign(hit, r); else t.push({ ...r });
        }
        return { data: null, error: null };
      }
      if (q.op === 'update') {
        const hit = t.filter(matches);
        hit.forEach(r => Object.assign(r, q.patch));
        return { data: q.wantRows ? hit.map(r => ({ ...r })) : null, error: null };
      }
      if (q.op === 'delete') {
        const keep = t.filter(r => !matches(r));
        t.length = 0;
        t.push(...keep);
        return { data: null, error: null };
      }
      let out = t.filter(matches).map(r => ({ ...r }));
      if (q.orderBy) {
        const { col, asc } = q.orderBy;
        out.sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (asc ? 1 : -1));
      }
      if (q.lim !== null) out = out.slice(0, q.lim);
      return { data: out, error: null };
    };
    const chain = {
      select: () => { q.wantRows = true; return chain; },
      insert: rows => { q.op = 'insert'; q.rows = Array.isArray(rows) ? rows : [rows]; return chain; },
      update: patch => { q.op = 'update'; q.patch = patch; return chain; },
      delete: () => { q.op = 'delete'; return chain; },
      upsert: (rows, opts = {}) => {
        q.op = 'upsert';
        q.rows = Array.isArray(rows) ? rows : [rows];
        q.conflict = opts.onConflict ? opts.onConflict.split(',') : [];
        return chain;
      },
      // Real PostgREST turns eq(col, null) into `col=eq.null`, which errors on typed columns
      // (it broke assignment start on staging). Fail the same way here so tests catch it.
      eq: (c, v) => {
        if (v === null || v === undefined) throw new Error(`eq(${c}, ${v}) is invalid in PostgREST; use .is(${c}, null)`);
        q.filters.push(r => r[c] === v); return chain;
      },
      is: (c, v) => { q.filters.push(r => (v === null ? r[c] === null || r[c] === undefined : r[c] === v)); return chain; },
      in: (c, vs) => { q.filters.push(r => vs.includes(r[c])); return chain; },
      gte: (c, v) => { q.filters.push(r => r[c] >= v); return chain; },
      order: (col, { ascending = true } = {}) => { q.orderBy = { col, asc: ascending }; return chain; },
      limit: n => { q.lim = n; return chain; },
      range: (a, b) => { q.lim = b + 1; return chain; },
      then: (resolve, reject) => Promise.resolve(exec()).then(resolve, reject),
    };
    return chain;
  }

  const auth = {
    admin: {
      async createUser(u) {
        authUsers.set(u.id, u);
        authLog.created.push(u);
        return { data: { user: { id: u.id } }, error: null };
      },
      async deleteUser(id) {
        authUsers.delete(id);
        authLog.deleted.push(id);
        return { error: null };
      },
    },
  };

  return { from, auth, tables, authUsers, authLog };
}

module.exports = { createFakeDb };
