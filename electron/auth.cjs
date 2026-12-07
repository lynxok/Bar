// Autenticación y autorización del servidor local de LYNX BarOS.
// - Contraseñas: scrypt con salt aleatorio (sin dependencias externas).
// - Sesiones: token aleatorio persistido en userData/sessions.json con expiración deslizante.
// - Autorización: allowlist de tablas y operaciones por rol.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días, se renueva con el uso
const SCRYPT_N = 16384, SCRYPT_R = 8, SCRYPT_P = 1, KEYLEN = 64;

// ---------- Contraseñas ----------
function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) throw new Error('Contraseña vacía');
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(password, stored) {
  try {
    if (typeof password !== 'string' || typeof stored !== 'string') return false;
    const [algo, n, r, p, saltB64, hashB64] = stored.split('$');
    if (algo !== 'scrypt') return false;
    const expected = Buffer.from(hashB64, 'base64');
    const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, { N: +n, r: +r, p: +p });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function safeEqualPlain(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ---------- Roles y permisos ----------
// Letras: r = leer (GET), c = crear (POST), u = actualizar (PUT), d = borrar (DELETE)
const ALL = 'rcud';
const LOGS_WRITE = 'c';
const ROLE_RULES = {
  superadmin: '*',
  admin: '*',
  cajero: {
    products: 'rcu', orders: 'rcu', expenses: 'rcu', salonTables: ALL, paymentOrders: 'rcu',
    comandas: ALL, rewards: 'r', customers: 'rcu', shifts: 'rcu', messages: ALL,
    floorPlans: 'r', loyaltyConfig: 'r', loyaltyTransactions: 'rc', clientOrders: ALL,
    billingDrafts: 'rcu', reservations: ALL, mugs: 'rcu', lockers: 'rcu', mugFills: 'rc', systemLogs: LOGS_WRITE, auditLogs: LOGS_WRITE,
  },
  mozo: {
    products: 'ru', orders: 'rc', salonTables: 'rcu', comandas: 'rcu', rewards: 'r',
    customers: 'rcu', shifts: 'r', messages: 'rcu', floorPlans: 'r', loyaltyConfig: 'r',
    loyaltyTransactions: 'rc', clientOrders: 'rcu', billingDrafts: 'c', reservations: 'rcu',
    mugs: 'ru', lockers: 'r', mugFills: 'rc',
    systemLogs: LOGS_WRITE, auditLogs: LOGS_WRITE,
  },
  cocinero: {
    products: 'ru', comandas: 'ru', salonTables: 'ru', messages: 'rcu', shifts: 'r',
    systemLogs: LOGS_WRITE, auditLogs: LOGS_WRITE,
  },
};

const KNOWN_TABLES = [
  'products', 'orders', 'expenses', 'config', 'salonTables', 'paymentOrders', 'systemLogs',
  'auditLogs', 'comandas', 'rewards', 'customers', 'shifts', 'users', 'messages', 'floorPlans',
  'loyaltyConfig', 'loyaltyTransactions', 'clientOrders', 'billingDrafts', 'reservations',
  'mugs', 'lockers', 'mugFills',
];

const METHOD_LETTER = { GET: 'r', POST: 'c', PUT: 'u', PATCH: 'u', DELETE: 'd' };

function normalizeRole(role) {
  const r = String(role || '').toLowerCase().trim();
  return ROLE_RULES[r] ? r : 'mozo';
}

function isAdminRole(role) {
  const r = normalizeRole(role);
  return r === 'admin' || r === 'superadmin';
}

function canAccess(role, table, method) {
  if (!KNOWN_TABLES.includes(table)) return false;
  const rules = ROLE_RULES[normalizeRole(role)];
  if (rules === '*') return true;
  const letter = METHOD_LETTER[String(method).toUpperCase()];
  return !!(letter && rules[table] && rules[table].includes(letter));
}

function readableTables(role) {
  return KNOWN_TABLES.filter(t => canAccess(role, t, 'GET'));
}

// Quita secretos de un usuario antes de enviarlo a cualquier cliente
function publicUser(u) {
  if (!u) return u;
  const { pin, passwordHash, ...rest } = u;
  return rest;
}

// ---------- Sesiones ----------
function createSessionStore(userDataPath) {
  const file = path.join(userDataPath, 'sessions.json');
  let sessions = new Map();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const now = Date.now();
    for (const [token, s] of Object.entries(raw)) if (s.exp > now) sessions.set(token, s);
  } catch { /* primera ejecución */ }

  let saveTimer = null;
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { fs.writeFileSync(file, JSON.stringify(Object.fromEntries(sessions)), { mode: 0o600 }); } catch (e) { console.error('No se pudo guardar sessions.json', e); }
    }, 500);
  };

  return {
    create(user) {
      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, {
        user: { id: user.id, name: user.name, role: user.role, permissions: user.permissions || [] },
        exp: Date.now() + SESSION_TTL_MS,
      });
      persist();
      return token;
    },
    get(token) {
      if (!token || typeof token !== 'string') return null;
      const s = sessions.get(token);
      if (!s) return null;
      if (s.exp < Date.now()) { sessions.delete(token); persist(); return null; }
      // Expiración deslizante (se renueva como máximo una vez por hora)
      if (s.exp - Date.now() < SESSION_TTL_MS - 60 * 60 * 1000) { s.exp = Date.now() + SESSION_TTL_MS; persist(); }
      return s;
    },
    revoke(token) { if (sessions.delete(token)) persist(); },
    revokeUser(userId) {
      let changed = false;
      for (const [t, s] of sessions) if (String(s.user.id) === String(userId)) { sessions.delete(t); changed = true; }
      if (changed) persist();
    },
    updateUser(user) {
      let changed = false;
      for (const s of sessions.values()) {
        if (String(s.user.id) === String(user.id)) {
          s.user = { id: user.id, name: user.name, role: user.role, permissions: user.permissions || [] };
          changed = true;
        }
      }
      if (changed) persist();
    },
  };
}

// ---------- Rate limit simple en memoria ----------
function createRateLimiter(max, windowMs) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
    if (arr.length >= max) { hits.set(key, arr); return false; }
    arr.push(now);
    hits.set(key, arr);
    if (hits.size > 5000) {
      for (const [k, v] of hits) {
        const fresh = v.filter(t => now - t < windowMs);
        if (fresh.length) hits.set(k, fresh);
        else hits.delete(k);
      }
      if (hits.size > 5000) hits.clear();
    }
    return true;
  };
}


// ---------- Validación de contenido por rol ----------
// canAccess decide QUÉ tabla/operación; esto decide QUÉ campos puede tocar el personal de salón.
// Los celulares cierran ventas localmente y mandan cambios parciales (stock, puntos, litros), así que
// mozo y cocinero solo pueden mover esos campos en la dirección que produce una venta.
const DEFAULT_DISCOUNT_LIMITS = { cajero: 100, mozo: 10, cocinero: 0 };
const MAX_POINTS_GAIN_PER_UPDATE = 10000;
const FLOOR_ROLES = new Set(['mozo', 'cocinero']);
const PRODUCT_FIELDS_FLOOR = new Set(['stock', 'prepCount', 'prepTimeTotal', 'updatedAt']);
const MUG_FIELDS_FLOOR = new Set(['totalMl', 'fillCount', 'lastFillAt', 'updatedAt']);

function discountLimitFor(role, limits) {
  const r = normalizeRole(role);
  if (r === 'admin' || r === 'superadmin') return 100;
  const raw = limits && limits[r];
  if (raw === undefined || raw === null || raw === '') return DEFAULT_DISCOUNT_LIMITS[r] ?? 0;
  const v = Number(raw);
  return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : (DEFAULT_DISCOUNT_LIMITS[r] ?? 0);
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v));
const extraKeys = (body, allowed) => Object.keys(body || {}).filter(k => !allowed.has(k));

/**
 * Devuelve un mensaje de error si el rol no puede escribir ese contenido, o null si está permitido.
 * `current` es el registro actual (para PUT) y `loyaltyConfig` la config global (para descuentos).
 */
function validateWrite({ role, table, method, body, current, loyaltyConfig }) {
  const r = normalizeRole(role);
  if (r === 'admin' || r === 'superadmin') return null;
  const m = String(method).toUpperCase();
  const b = body || {};

  if (table === 'orders' && (m === 'POST' || m === 'PUT' || m === 'PATCH')) {
    const pct = Number(b.discountPct) || 0;
    const max = discountLimitFor(r, loyaltyConfig && loyaltyConfig.staffDiscountLimits);
    if (pct > max) return `Descuento de ${pct}% supera el tope del rol (${max}%)`;
    return null;
  }
  if (!FLOOR_ROLES.has(r)) return null;

  if (table === 'products' && (m === 'PUT' || m === 'PATCH')) {
    const extra = extraKeys(b, PRODUCT_FIELDS_FLOOR);
    if (extra.length) return `Sin permiso para modificar ${extra.join(', ')} de productos`;
    if ('stock' in b && current && num(b.stock) > num(current.stock || 0)) return 'Solo se puede descontar stock';
    for (const k of ['prepCount', 'prepTimeTotal']) {
      if (k in b && current && num(b[k]) < num(current[k] || 0)) return `${k} no puede bajar`;
    }
    return null;
  }
  if (table === 'customers') {
    if (m === 'POST' && num(b.points || 0) > 0) return 'Un cliente nuevo arranca con 0 puntos';
    if (m === 'PUT' || m === 'PATCH') {
      if (current && 'dni' in b && String(b.dni) !== String(current.dni)) return 'Sin permiso para cambiar el DNI';
      if ('points' in b && current && num(b.points) - num(current.points || 0) > MAX_POINTS_GAIN_PER_UPDATE) {
        return 'Suma de puntos fuera de rango';
      }
    }
    return null;
  }
  if (table === 'mugs' && (m === 'PUT' || m === 'PATCH')) {
    const extra = extraKeys(b, MUG_FIELDS_FLOOR);
    if (extra.length) return `Sin permiso para modificar ${extra.join(', ')} del vaso`;
    for (const k of ['totalMl', 'fillCount']) {
      if (k in b && current && num(b[k]) < num(current[k] || 0)) return `${k} no puede bajar`;
    }
    return null;
  }
  return null;
}

/** ¿Puede `actorRole` crear/editar/borrar al usuario `target` o asignarle `newRole`? */
function validateUserWrite({ actorRole, method, target, newRole }) {
  const actorIsSuper = normalizeRole(actorRole) === 'superadmin';
  if (actorIsSuper) return null;
  const m = String(method).toUpperCase();
  if (target && normalizeRole(target.role) === 'superadmin' && (m === 'PUT' || m === 'PATCH' || m === 'DELETE')) {
    return 'Solo un Superadmin puede modificar o borrar a otro Superadmin';
  }
  if (newRole !== undefined && String(newRole || '').trim().toLowerCase() === 'superadmin') {
    return 'Solo un Superadmin puede asignar ese rol';
  }
  return null;
}

module.exports = {
  hashPassword, verifyPassword, safeEqualPlain,
  canAccess, readableTables, isAdminRole, normalizeRole, publicUser,
  createSessionStore, createRateLimiter, KNOWN_TABLES,
  validateWrite, validateUserWrite, discountLimitFor,
};
