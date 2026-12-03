// Records live in Firestore in this project. ios_client_retention and ios_website_tracker go to the
// Oracle database instead when all ORACLE_* secrets are set. Memory is used ONLY for automated tests
// (STORE=memory); the live app never keeps records in memory only.
const crypto = require('crypto');
const config = require('./config');

const TRACKER_TABLES = ['ios_client_retention', 'ios_website_tracker'];
const newId = () => crypto.randomBytes(10).toString('base64url');
const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));

class MemoryStore {
  constructor() { this.c = new Map(); }
  _m(col) { if (!this.c.has(col)) this.c.set(col, new Map()); return this.c.get(col); }
  async get(col, id) { return clone(this._m(col).get(id)) || null; }
  async set(col, id, data) { this._m(col).set(id, clone({ ...data, id })); return id; }
  async merge(col, id, patch) { const cur = this._m(col).get(id) || {}; return this.set(col, id, { ...cur, ...patch }); }
  async add(col, data) { return this.set(col, newId(), data); }
  async claim(col, id, data) { if (this._m(col).has(id)) return false; await this.set(col, id, data); return true; }
  async del(col, id) { this._m(col).delete(id); }
  async where(col, field, value) { return [...this._m(col).values()].filter((d) => d[field] === value).map(clone); }
  async all(col) { return [...this._m(col).values()].map(clone); }
  async ping() { return true; }
}

class FirestoreStore {
  constructor() {
    const { Firestore } = require('@google-cloud/firestore');
    this.db = new Firestore({ ignoreUndefinedProperties: true });
  }
  _d(col, id) { return this.db.collection(col).doc(String(id)); }
  async get(col, id) { const s = await this._d(col, id).get(); return s.exists ? { ...s.data(), id: s.id } : null; }
  async set(col, id, data) { await this._d(col, id).set({ ...data, id: String(id) }); return String(id); }
  async merge(col, id, patch) { await this._d(col, id).set({ ...patch, id: String(id) }, { merge: true }); return String(id); }
  async add(col, data) { return this.set(col, newId(), data); }
  async claim(col, id, data) {
    try { await this._d(col, id).create({ ...data, id: String(id) }); return true; }
    catch (e) { if (e.code === 6) return false; throw e; }
  }
  async del(col, id) { await this._d(col, id).delete(); }
  async where(col, field, value) {
    const q = await this.db.collection(col).where(field, '==', value).get();
    return q.docs.map((s) => ({ ...s.data(), id: s.id }));
  }
  async all(col) { const q = await this.db.collection(col).get(); return q.docs.map((s) => ({ ...s.data(), id: s.id })); }
  async ping() { await this.db.collection('ios_health').limit(1).get(); return true; }
}

// Oracle: one row per record (ID + JSON document), tables created if missing.
class OracleTracker {
  constructor() { this.pool = null; this.ready = false; }
  async _pool() {
    if (this.pool) return this.pool;
    const oracledb = require('oracledb');
    this.oracledb = oracledb;
    this.pool = await oracledb.createPool({
      user: config.env('ORACLE_USER_SECRET'), password: config.env('ORACLE_PASSWORD_SECRET'),
      connectString: config.env('ORACLE_DSN_SECRET'), poolMin: 0, poolMax: 4,
    });
    return this.pool;
  }
  async _run(sql, binds = {}, opts = {}) {
    const conn = await (await this._pool()).getConnection();
    try { return await conn.execute(sql, binds, { autoCommit: true, ...opts }); } finally { await conn.close(); }
  }
  async _ensure() {
    if (this.ready) return;
    for (const t of TRACKER_TABLES) {
      try {
        await this._run(`CREATE TABLE ${t} (id VARCHAR2(400) PRIMARY KEY, doc CLOB CHECK (doc IS JSON), updated_at TIMESTAMP DEFAULT SYSTIMESTAMP)`);
      } catch (e) { if (!/ORA-00955/.test(e.message)) throw e; }
    }
    this.ready = true;
  }
  async ping() { await this._run('SELECT 1 FROM DUAL'); return true; }
  _rows(r) { return (r.rows || []).map((row) => ({ ...JSON.parse(row.DOC), id: row.ID })); }
  async get(t, id) { await this._ensure(); const r = await this._run(`SELECT id, doc FROM ${t} WHERE id = :id`, { id: String(id) }, this._o()); return this._rows(r)[0] || null; }
  _o() { return { outFormat: this.oracledb.OUT_FORMAT_OBJECT, fetchInfo: { DOC: { type: this.oracledb.STRING } } }; }
  async set(t, id, data) {
    await this._ensure();
    const doc = JSON.stringify({ ...data, id: String(id) });
    await this._run(`MERGE INTO ${t} x USING (SELECT :id id FROM DUAL) s ON (x.id = s.id)
      WHEN MATCHED THEN UPDATE SET doc = :doc, updated_at = SYSTIMESTAMP
      WHEN NOT MATCHED THEN INSERT (id, doc) VALUES (:id, :doc)`, { id: String(id), doc });
    return String(id);
  }
  async merge(t, id, patch) { const cur = (await this.get(t, id)) || {}; return this.set(t, id, { ...cur, ...patch }); }
  async all(t) { await this._ensure(); return this._rows(await this._run(`SELECT id, doc FROM ${t}`, {}, this._o())); }
  async where(t, f, v) { return (await this.all(t)).filter((d) => d[f] === v); }
}

class Store {
  constructor() {
    this.kind = process.env.STORE === 'memory' ? 'memory' : 'firestore';
    this.main = this.kind === 'memory' ? new MemoryStore() : new FirestoreStore();
    this.oracle = config.oracleConfigured() ? new OracleTracker() : null;
  }
  _for(col) { return this.oracle && TRACKER_TABLES.includes(col) ? this.oracle : this.main; }
  get(c, id) { return this._for(c).get(c, id); }
  set(c, id, d) { return this._for(c).set(c, id, d); }
  merge(c, id, p) { return this._for(c).merge(c, id, p); }
  add(c, d) { return this.main.add(c, d); }
  claim(c, id, d) { return this.main.claim(c, id, d); }
  del(c, id) { return this.main.del(c, id); }
  where(c, f, v) { return this._for(c).where(c, f, v); }
  all(c) { return this._for(c).all(c); }
  async oracleReachable() {
    if (!this.oracle) return false;
    try { return await Promise.race([this.oracle.ping(), new Promise((r) => setTimeout(() => r(false), 4000))]); }
    catch { return false; }
  }
}

let store;
module.exports = { get store() { return (store ||= new Store()); }, reset() { store = new Store(); return store; }, TRACKER_TABLES };
