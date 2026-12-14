import { randomBytes } from '@noble/hashes/utils.js';
import { describe, expect, it, vi } from 'vitest';
import { computeBalance, filterExpenses, scopeValue } from '../balances';
import { expensesToCsv } from '../csv';
import { inviteLookup, newInviteCode, unwrapGroupKeyFromInvite, wrapGroupKeyForInvite } from '../crypto';
import { groupKey, keyForRow, setActiveKey } from '../keyring';
import {
  allocate,
  groupBalance,
  myShareIn,
  settleUp,
  shareAmounts,
  shareFraction,
  validateSplit,
} from '../splits';
import { LocalStore } from '../store';
import { pull, push } from '../sync';
import { groupExpenseAlerts } from '../groupAlerts';
import { formatMoney } from '../money';
import type { Expense } from '../types';
import { exp, MemoryKV } from './helpers';

vi.mock('expo-crypto', () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));
const { acceptInvite, createGroup, createInvite, extractInviteCode, refreshGroups, removeMember } = await import('../groups');

const G = { id: 'g1', base_currency: 'CAD' };
const equal = (...ids: string[]) => ({ mode: 'equal' as const, shares: ids.map((user_id) => ({ user_id, value: 1 })) });

describe('repartos', () => {
  it('reparte sin perder céntimos', () => {
    const m = allocate(100, [
      { user_id: 'a', value: 1 },
      { user_id: 'b', value: 1 },
      { user_id: 'c', value: 1 },
    ]);
    expect([...m.values()].sort()).toEqual([33.33, 33.33, 33.34]);
    expect([...m.values()].reduce((s, v) => s + v, 0)).toBeCloseTo(100, 10);
    expect([...allocate(-10, [{ user_id: 'a', value: 1 }, { user_id: 'b', value: 2 }]).values()]).toEqual([-3.33, -6.67]);
  });

  it('por porcentaje y por importes exactos', () => {
    const pct = shareAmounts(80, { mode: 'percent', shares: [{ user_id: 'a', value: 25 }, { user_id: 'b', value: 75 }] });
    expect(pct.get('a')).toBe(20);
    expect(pct.get('b')).toBe(60);
    const ex = shareAmounts(50, { mode: 'exact', shares: [{ user_id: 'a', value: 12.5 }, { user_id: 'b', value: 37.5 }] });
    expect(ex.get('a')).toBe(12.5);
    expect(ex.get('b')).toBe(37.5);
  });

  it('valida porcentajes e importes', () => {
    expect(validateSplit({ mode: 'percent', shares: [{ user_id: 'a', value: 60 }, { user_id: 'b', value: 30 }] }, 10)).toMatch(/100/);
    expect(validateSplit({ mode: 'percent', shares: [{ user_id: 'a', value: 60 }, { user_id: 'b', value: 40 }] }, 10)).toBeNull();
    expect(validateSplit({ mode: 'exact', shares: [{ user_id: 'a', value: 4 }] }, 10)).toMatch(/deben sumar/);
    expect(validateSplit({ mode: 'exact', shares: [{ user_id: 'a', value: 4 }, { user_id: 'b', value: 6 }] }, -10)).toBeNull();
    expect(validateSplit(equal(), 10)).toMatch(/al menos una/);
  });
});

describe('saldos del grupo', () => {
  const expenses = [
    // a paga 90 entre a, b y c; b paga 30 entre a y b; c paga 12 USD (sin convertir)
    exp('x1', { group_id: 'g1', paid_by: 'a', amount: 90, amount_base: 90, split: equal('a', 'b', 'c') }),
    exp('x2', { group_id: 'g1', paid_by: 'b', amount: 30, amount_base: 30, split: equal('a', 'b') }),
    exp('x3', { group_id: 'g1', paid_by: 'c', amount: 12, currency: 'USD', base_currency: 'EUR', amount_base: 11, split: equal('c') }),
    exp('x4', { group_id: 'otro', paid_by: 'a', amount: 1000, amount_base: 1000, split: equal('b') }),
  ];

  it('calcula quién debe a quién', () => {
    const b = groupBalance(expenses, G);
    expect(b.total).toBe(120);
    expect(b.unconverted).toBe(1);
    expect(Object.fromEntries(b.net)).toEqual({ a: 45, b: -15, c: -30 });
    expect(settleUp(b.net)).toEqual([
      { from: 'c', to: 'a', amount: 30 },
      { from: 'b', to: 'a', amount: 15 },
    ]);
  });

  it('un pago registrado salda la deuda y no cuenta como gasto', () => {
    const paid = [...expenses, exp('t1', { group_id: 'g1', paid_by: 'c', transfer_to: 'a', amount: 30, amount_base: 30 })];
    const b = groupBalance(paid, G);
    expect(b.total).toBe(120);
    expect(settleUp(b.net)).toEqual([{ from: 'b', to: 'a', amount: 15 }]);
    expect(filterExpenses(paid, {}).map((e) => e.id)).not.toContain('t1');
  });

  it('mínimo de transferencias con varias personas', () => {
    const t = settleUp(new Map([['a', 50], ['b', 30], ['c', -40], ['d', -40]]));
    expect(t).toHaveLength(3);
    expect(t.reduce((s, x) => s + x.amount, 0)).toBe(80);
  });

  it('tus totales: gastos personales y tu parte de los compartidos', () => {
    const list = [...expenses, exp('p1', { amount: 7, amount_base: 7 })];
    expect(shareFraction(list[0], 'b')).toBeCloseTo(1 / 3);
    expect(myShareIn(list[0], 'b', 'CAD')).toBe(30);
    expect(myShareIn(list[2], 'b', 'CAD')).toBe(0);
    const l = { categories: new Map(), merchants: new Map(), events: new Map() };
    const scope = { kind: 'me' as const, userId: 'b' };
    const r = computeBalance(list, 'day', l, { scope }, scopeValue(scope, 'CAD'));
    // x1 (30) + x2 (15) + x4 (1000, de otro grupo) + p1 (7, personal)
    expect(r.total).toBe(1052);
    const g = { kind: 'group' as const, groupId: 'g1', currency: 'CAD' };
    expect(computeBalance(list, 'day', l, { scope: g }, scopeValue(g, 'CAD')).total).toBe(120);
  });

  it('el CSV incluye grupo, quién pagó y tu parte', () => {
    const csv = expensesToCsv(expenses.slice(0, 1), { categories: new Map(), merchants: new Map(), events: new Map() }, {
      userId: 'b',
      groups: [{ id: 'g1', name: 'Familia', base_currency: 'CAD', created_by: 'a', members: [{ user_id: 'a', display_name: 'Ana', role: 'owner' }] }],
    });
    expect(csv).toMatch(/Familia,Ana,30\.00/);
  });
});

describe('invitaciones', () => {
  it('el código abre la clave del grupo y el servidor solo ve un resumen', () => {
    const code = newInviteCode();
    const key = randomBytes(32);
    const wrapped = wrapGroupKeyForInvite(code, key, 'g1');
    expect(unwrapGroupKeyFromInvite(code.toLowerCase().replace(/-/g, ' '), wrapped, 'g1')).toEqual(key);
    expect(() => unwrapGroupKeyFromInvite(newInviteCode(), wrapped, 'g1')).toThrow();
    expect(inviteLookup(code)).toBe(inviteLookup(code.toLowerCase()));
    expect(inviteLookup(code)).not.toContain(code.replace(/-/g, ''));
  });

  it('extrae el código de un enlace o de un mensaje', () => {
    const code = 'ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-2345-6789';
    expect(extractInviteCode(`https://gastos.app/join#${code}`)).toBe(code);
    expect(extractInviteCode(`exp://192.168.1.2:8081/--/join?code=${code}`)).toBe(code);
    expect(extractInviteCode(`Te invito… pega este código:\n${code.toLowerCase()}\n`)).toBe(code);
  });
});

// --- flujo completo con un Supabase de mentira ------------------------------------
type Row = Record<string, unknown>;

function fakeSupabase() {
  const db: Record<string, Row[]> = {};
  let clock = Date.parse('2026-05-01T00:00:00Z');
  let uid = '';
  const table = (t: string) => (db[t] ??= []);
  const stamp = (r: Row) => {
    clock += 1000;
    r.synced_at = new Date(clock).toISOString();
  };
  // RLS simplificada: cada usuario ve sus filas y las de sus grupos.
  const member = (gid: unknown) => table('group_members').some((m) => m.group_id === gid && m.user_id === uid);
  const visible = (t: string, r: Row) => {
    if (t === 'group_keys') return r.user_id === uid;
    if (t === 'groups' || t === 'group_members') return member(r.group_id ?? r.id);
    if (t === 'profiles') return true;
    return r.owner_id === uid || (r.group_id != null && member(r.group_id));
  };

  function builder(t: string) {
    const filters: ((r: Row) => boolean)[] = [];
    let op: { kind: 'select' | 'update' | 'delete'; values?: Row } = { kind: 'select' };
    let limit = Infinity;
    const q = {
      select: () => q,
      order: () => q,
      limit: (n: number) => ((limit = n), q),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      gt: (c: string, v: string) => (filters.push((r) => Date.parse(String(r[c])) > Date.parse(v)), q),
      maybeSingle: () => q,
      update: (values: Row) => ((op = { kind: 'update', values }), q),
      delete: () => ((op = { kind: 'delete' }), q),
      insert: async (rows: Row | Row[]) => {
        for (const r of Array.isArray(rows) ? rows : [rows]) {
          const row = { ...r };
          stamp(row);
          table(t).push(row);
          if (t === 'groups') table('group_members').push({ group_id: row.id, user_id: row.created_by, role: 'owner' });
        }
        return { error: null };
      },
      upsert: async (rows: Row | Row[], opts?: { ignoreDuplicates?: boolean }) => {
        for (const r of Array.isArray(rows) ? rows : [rows]) {
          const i = table(t).findIndex((x) => (r.id ? x.id === r.id : x.group_id === r.group_id && x.user_id === r.user_id));
          if (i >= 0) {
            if (opts?.ignoreDuplicates) continue;
            if (table(t)[i].owner_id !== uid) return { error: { message: 'RLS: insert exige ser el propietario' } };
            table(t)[i] = { ...r };
            stamp(table(t)[i]);
          } else {
            const row = { ...r };
            stamp(row);
            table(t).push(row);
          }
        }
        return { error: null };
      },
      then(resolve: (r: { data: unknown; error: null }) => void) {
        const rows = table(t).filter((r) => visible(t, r) && filters.every((f) => f(r)));
        if (op.kind === 'update') for (const r of rows) {
          Object.assign(r, op.values);
          stamp(r);
        }
        if (op.kind === 'delete') db[t] = table(t).filter((r) => !rows.includes(r));
        const sorted = [...rows].sort((a, b) => String(a.synced_at).localeCompare(String(b.synced_at)));
        resolve({ data: op.kind === 'select' ? sorted.slice(0, limit).map((r) => ({ ...r })) : null, error: null });
      },
    };
    return q;
  }

  const client = {
    from: builder,
    rpc: async (_name: string, args: { p_lookup: string }) => {
      const inv = table('group_invites').find((i) => i.lookup === args.p_lookup && !i.revoked_at);
      if (!inv) return { data: null, error: { message: 'invalid_invite' } };
      if (!member(inv.group_id)) table('group_members').push({ group_id: inv.group_id, user_id: uid, role: 'member' });
      return { data: [{ group_id: inv.group_id, wrapped_group_key: inv.wrapped_group_key }], error: null };
    },
  };
  return { client: client as never, db, as: (u: string) => (uid = u) };
}

async function device(userId: string) {
  const s = new LocalStore(new MemoryKV());
  await s.load();
  s.setSettings({ userId });
  return { store: s, me: { userId, dataKey: randomBytes(32) } };
}

describe('grupos de punta a punta', () => {
  it('crear, invitar, unirse, compartir gastos y salir', async () => {
    const { client, db, as } = fakeSupabase();
    const ana = await device('ana');
    const beto = await device('beto');
    db.profiles = [
      { id: 'ana', display_name: 'Ana' },
      { id: 'beto', display_name: 'Beto' },
    ];

    // Ana crea el grupo y un gasto compartido
    as('ana');
    setActiveKey('ana', ana.me.dataKey);
    const gid = await createGroup(client, ana.me, 'Viaje a Japón', 'JPY');
    await refreshGroups(client, ana.store, ana.me);
    expect(ana.store.group(gid)?.name).toBe('Viaje a Japón');
    expect(JSON.stringify(db.groups)).not.toMatch(/Japón/);
    ana.store.insert('expenses', { ...exp('x1', { owner_id: 'ana', paid_by: 'ana', amount: 3000, currency: 'JPY', split: equal('ana', 'beto') }), group_id: gid } as never);
    ana.store.insert('expenses', exp('privado', { owner_id: 'ana' }) as never);
    await push(client, ana.store, keyForRow);
    const code = await createInvite(client, gid);

    // Beto entra con el código y descarga el gasto compartido (no el privado)
    as('beto');
    setActiveKey('beto', beto.me.dataKey);
    expect(await acceptInvite(client, beto.me, `Únete: ${code}`)).toBe(gid);
    await refreshGroups(client, beto.store, beto.me);
    expect(groupKey(gid)).not.toBeNull();
    expect(beto.store.group(gid)?.members.map((m) => m.display_name)).toEqual(['Beto', 'Ana']);
    const fresh: Expense[] = [];
    const now = new Date();
    const alertsFor = (known: string[]) =>
      groupExpenseAlerts(fresh, { me: 'beto', groups: beto.store.settings.groups ?? [], knownGroupIds: known, now });
    await pull(client, beto.store, keyForRow, (rows) => fresh.push(...rows));
    expect(beto.store.all('expenses').map((e) => e.id)).toEqual(['x1']);
    expect(groupBalance(beto.store.all('expenses'), beto.store.group(gid)!).net.get('beto')).toBe(-1500);
    // grupo recién unido: su historial llega sin avisar
    expect(fresh.map((e) => e.id)).toEqual(['x1']);
    expect(alertsFor([])).toEqual([]);

    // Ana añade otro gasto: Beto recibe un aviso con su parte
    as('ana');
    setActiveKey('ana', ana.me.dataKey);
    const at = now.toISOString();
    ana.store.insert('expenses', { ...exp('x2', { owner_id: 'ana', paid_by: 'ana', name: 'Ramen', amount: 2000, currency: 'JPY', split: equal('ana', 'beto'), created_at: at }), group_id: gid } as never);
    await push(client, ana.store, keyForRow);
    as('beto');
    setActiveKey('beto', beto.me.dataKey);
    fresh.length = 0;
    await pull(client, beto.store, keyForRow, (rows) => fresh.push(...rows));
    expect(fresh.map((e) => e.id)).toEqual(['x2']);
    expect(alertsFor([gid])).toEqual([
      { key: 'expense:x2', groupId: gid, expenseId: 'x2', title: 'Nuevo gasto en «Viaje a Japón»', body: `Ana añadió «Ramen» (${formatMoney(2000, 'JPY')}). Tu parte: ${formatMoney(1000, 'JPY')}.` },
    ]);
    // los gastos propios no avisan
    expect(groupExpenseAlerts(fresh, { me: 'ana', groups: beto.store.settings.groups ?? [], knownGroupIds: [gid], now })).toEqual([]);

    // Beto corrige el gasto de Ana: se actualiza, no se inserta
    beto.store.update('expenses', 'x1', { amount: 4000 });
    await push(client, beto.store, keyForRow);
    expect(beto.store.pendingCount()).toBe(0);

    as('ana');
    setActiveKey('ana', ana.me.dataKey);
    await refreshGroups(client, ana.store, ana.me);
    await pull(client, ana.store, keyForRow);
    expect(ana.store.get('expenses', 'x1')?.amount).toBe(4000);

    // Beto sale: sus copias locales del grupo desaparecen
    as('beto');
    setActiveKey('beto', beto.me.dataKey);
    await removeMember(client, gid, 'beto');
    await refreshGroups(client, beto.store, beto.me);
    expect(beto.store.settings.groups).toEqual([]);
    expect(beto.store.all('expenses')).toEqual([]);
  });
});
