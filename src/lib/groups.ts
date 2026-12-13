import type { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'expo-crypto';
import {
  inviteLookup,
  newGroupKey,
  newInviteCode,
  normalizeInviteCode,
  openJson,
  sealJson,
  unwrapGroupKeyForSelf,
  unwrapGroupKeyFromInvite,
  wrapGroupKeyForInvite,
  wrapGroupKeyForSelf,
} from './crypto';
import { addGroupKey, groupKey, setGroupKeys } from './keyring';
import type { LocalStore } from './store';
import type { GroupInfo, GroupMember } from './types';
import { t } from './i18n';

/** Contenido cifrado de un grupo. */
interface GroupPayload {
  name: string;
  base_currency: string;
}

interface Identity {
  userId: string;
  dataKey: Uint8Array;
}

const groupAad = (id: string) => `groups:${id}`;

/**
 * Descarga los grupos del usuario y sus claves, y los guarda en el dispositivo.
 * Si aparece un grupo nuevo, se reinician los cursores para descargar sus datos
 * anteriores. Las filas de grupos de los que ya no forma parte se borran del dispositivo.
 */
export async function refreshGroups(sb: SupabaseClient, store: LocalStore, me: Identity): Promise<GroupInfo[]> {
  const { data: keyRows, error: kErr } = await sb
    .from('group_keys')
    .select('group_id, wrapped_group_key')
    .eq('user_id', me.userId);
  if (kErr) throw new Error(t('Error al leer las claves de grupo: {e}', { e: kErr.message }));
  const keys = new Map<string, Uint8Array>();
  for (const r of (keyRows ?? []) as { group_id: string; wrapped_group_key: string }[]) {
    try {
      keys.set(r.group_id, unwrapGroupKeyForSelf(me.dataKey, r.wrapped_group_key, r.group_id, me.userId));
    } catch {
      // copia dañada: se ignora
    }
  }

  const { data: groupRows, error: gErr } = await sb.from('groups').select('id, created_by, payload, deleted_at');
  if (gErr) throw new Error(t('Error al leer los grupos: {e}', { e: gErr.message }));
  const { data: memberRows, error: mErr } = await sb.from('group_members').select('group_id, user_id, role');
  if (mErr) throw new Error(t('Error al leer los miembros: {e}', { e: mErr.message }));
  const members = (memberRows ?? []) as { group_id: string; user_id: string; role: 'owner' | 'member' }[];
  const myGroups = new Set(members.filter((m) => m.user_id === me.userId).map((m) => m.group_id));

  const userIds = [...new Set(members.map((m) => m.user_id))];
  const names = new Map<string, string>();
  if (userIds.length) {
    const { data: profiles } = await sb.from('profiles').select('id, display_name').in('id', userIds);
    for (const p of (profiles ?? []) as { id: string; display_name: string | null }[])
      if (p.display_name) names.set(p.id, p.display_name);
  }

  const groups: GroupInfo[] = [];
  for (const g of (groupRows ?? []) as { id: string; created_by: string; payload: string; deleted_at: string | null }[]) {
    const key = keys.get(g.id);
    if (!key || g.deleted_at || !myGroups.has(g.id)) continue;
    let payload: GroupPayload;
    try {
      payload = openJson<GroupPayload>(key, g.payload, groupAad(g.id));
    } catch {
      continue;
    }
    const list: GroupMember[] = members
      .filter((m) => m.group_id === g.id)
      .map((m) => ({ user_id: m.user_id, role: m.role, display_name: names.get(m.user_id) ?? t('Sin nombre') }))
      .sort((a, b) => (a.user_id === me.userId ? -1 : b.user_id === me.userId ? 1 : a.display_name.localeCompare(b.display_name)));
    groups.push({ id: g.id, created_by: g.created_by, name: payload.name, base_currency: payload.base_currency, members: list });
  }
  groups.sort((a, b) => a.name.localeCompare(b.name));

  const active = new Map([...keys].filter(([id]) => groups.some((g) => g.id === id)));
  setGroupKeys(active);
  const known = new Set(store.settings.groupKeyIds ?? []);
  const isNew = [...active.keys()].some((id) => !known.has(id));
  store.setSettings({
    groups,
    groupKeyIds: [...active.keys()],
    ...(isNew ? { cursors: {} } : {}),
  });
  store.purgeGroups(new Set(active.keys()));
  return groups;
}

export async function createGroup(sb: SupabaseClient, me: Identity, name: string, baseCurrency: string): Promise<string> {
  const id = randomUUID();
  const key = newGroupKey();
  const payload = sealJson(key, { name: name.trim(), base_currency: baseCurrency } satisfies GroupPayload, groupAad(id));
  const now = new Date().toISOString();
  const { error } = await sb.from('groups').insert({ id, created_by: me.userId, payload, updated_at: now });
  if (error) throw new Error(t('No se pudo crear el grupo: {e}', { e: error.message }));
  const { error: kErr } = await sb.from('group_keys').insert({
    group_id: id,
    user_id: me.userId,
    wrapped_group_key: wrapGroupKeyForSelf(me.dataKey, key, id, me.userId),
  });
  if (kErr) throw new Error(t('No se pudo guardar la clave del grupo: {e}', { e: kErr.message }));
  addGroupKey(id, key);
  return id;
}

export async function updateGroup(sb: SupabaseClient, group: GroupInfo, patch: Partial<GroupPayload>): Promise<void> {
  const key = groupKey(group.id);
  if (!key) throw new Error(t('Falta la clave del grupo.'));
  const payload = sealJson(
    key,
    { name: (patch.name ?? group.name).trim(), base_currency: patch.base_currency ?? group.base_currency } satisfies GroupPayload,
    groupAad(group.id),
  );
  const { error } = await sb.from('groups').update({ payload, updated_at: new Date().toISOString() }).eq('id', group.id);
  if (error) throw new Error(t('No se pudo guardar el grupo: {e}', { e: error.message }));
}

/** Crea una invitación y devuelve su código. Caduca a los 14 días. */
export async function createInvite(sb: SupabaseClient, groupId: string): Promise<string> {
  const key = groupKey(groupId);
  if (!key) throw new Error(t('Falta la clave del grupo.'));
  const code = newInviteCode();
  const { error } = await sb.from('group_invites').insert({
    group_id: groupId,
    lookup: inviteLookup(code),
    wrapped_group_key: wrapGroupKeyForInvite(code, key, groupId),
  });
  if (error) throw new Error(t('No se pudo crear la invitación: {e}', { e: error.message }));
  return code;
}

/** Entra en un grupo con un código de invitación. Devuelve el id del grupo. */
export async function acceptInvite(sb: SupabaseClient, me: Identity, rawCode: string): Promise<string> {
  const code = normalizeInviteCode(extractInviteCode(rawCode));
  if (code.replace(/-/g, '').length !== 32) throw new Error(t('El código no es válido. Revisa que esté completo.'));
  const { data, error } = await sb.rpc('accept_group_invite', { p_lookup: inviteLookup(code) });
  if (error) {
    if (/invalid_invite/.test(error.message)) throw new Error(t('La invitación no existe, caducó o fue anulada.'));
    throw new Error(error.message);
  }
  const row = (Array.isArray(data) ? data[0] : data) as { group_id: string; wrapped_group_key: string } | undefined;
  if (!row) throw new Error(t('La invitación no existe, caducó o fue anulada.'));
  let key: Uint8Array;
  try {
    key = unwrapGroupKeyFromInvite(code, row.wrapped_group_key, row.group_id);
  } catch {
    throw new Error(t('No se pudo abrir la invitación.'));
  }
  const { error: kErr } = await sb.from('group_keys').upsert(
    { group_id: row.group_id, user_id: me.userId, wrapped_group_key: wrapGroupKeyForSelf(me.dataKey, key, row.group_id, me.userId) },
    { onConflict: 'group_id,user_id', ignoreDuplicates: true },
  );
  if (kErr) throw new Error(t('No se pudo guardar la clave del grupo: {e}', { e: kErr.message }));
  addGroupKey(row.group_id, key);
  return row.group_id;
}

/** Saca el código de un enlace de invitación o de un texto pegado. */
export function extractInviteCode(text: string): string {
  const m = text.match(/(?:[#?&]code=|#)([A-Za-z0-9-]{20,})/);
  if (m) return m[1];
  const groups = text.toUpperCase().match(/[A-Z0-9]{4}(?:-[A-Z0-9]{4}){7}/);
  return groups ? groups[0] : text.trim();
}

/** Sale de un grupo (o, si es el propietario, quita a otro miembro). */
export async function removeMember(sb: SupabaseClient, groupId: string, userId: string): Promise<void> {
  await sb.from('group_keys').delete().eq('group_id', groupId).eq('user_id', userId);
  const { error } = await sb.from('group_members').delete().eq('group_id', groupId).eq('user_id', userId);
  if (error) throw new Error(error.message);
}

export async function revokeInvites(sb: SupabaseClient, groupId: string): Promise<void> {
  const { error } = await sb
    .from('group_invites')
    .update({ revoked_at: new Date().toISOString() })
    .eq('group_id', groupId)
    .is('revoked_at', null);
  if (error) throw new Error(error.message);
}

export async function setDisplayName(sb: SupabaseClient, userId: string, name: string): Promise<void> {
  const { error } = await sb
    .from('profiles')
    .update({ display_name: name.trim() || null, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) throw new Error(error.message);
}
