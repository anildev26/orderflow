import { create } from 'zustand';
import { createClient } from '@/lib/supabase';
import { collapseMediatorName, mediatorNameKey, type MediatorRecord } from '@/lib/mediators';

interface MediatorStore {
  mediators: MediatorRecord[];
  loaded: boolean;
  ensureLoaded: () => Promise<void>;
  refresh: () => Promise<void>;
  addMediator: (input: { name: string; nameKey: string; phoneNormalized: string; phoneDisplay: string }) => Promise<MediatorRecord>;
  updateMediator: (id: string, input: { name: string; nameKey: string; phoneNormalized: string; phoneDisplay: string }) => Promise<void>;
  deleteMediator: (id: string) => Promise<void>;
  /** Save another name for a contact (same person, same number). */
  addOtherName: (id: string, name: string) => Promise<void>;
  removeOtherName: (id: string, name: string) => Promise<void>;
  /** False until the other_names column exists (migration add_mediator_other_names.sql). */
  otherNamesReady: boolean;
}

function mapRow(row: Record<string, unknown>): MediatorRecord {
  return {
    id: row.id as string,
    name: (row.name as string) || '',
    nameKey: (row.name_key as string) || mediatorNameKey((row.name as string) || ''),
    phoneDisplay: (row.phone_display as string) || '',
    phoneNormalized: (row.phone_normalized as string) || '',
    otherNames: Array.isArray(row.other_names) ? (row.other_names as unknown[]).filter((n): n is string => typeof n === 'string' && n.trim() !== '') : [],
  };
}

const OTHER_NAMES_MISSING = /other_names/;
export const OTHER_NAMES_SETUP_MESSAGE = 'Other names need a one-time database update (add_mediator_other_names.sql). Ask the app owner to run it.';

async function fetchRows(): Promise<{ rows: MediatorRecord[]; otherNamesReady: boolean }> {
  const supabase = createClient();
  let data: Record<string, unknown>[] | null;
  let error: { message: string } | null;
  ({ data, error } = await supabase
    .from('mediators')
    .select('id, name, name_key, phone_display, phone_normalized, other_names')
    .order('name', { ascending: true }));
  let otherNamesReady = true;
  // Before the migration runs the column doesn't exist: load without it so nothing else breaks.
  if (error && OTHER_NAMES_MISSING.test(error.message || '')) {
    otherNamesReady = false;
    ({ data, error } = await supabase
      .from('mediators')
      .select('id, name, name_key, phone_display, phone_normalized')
      .order('name', { ascending: true }));
  }
  if (error) throw new Error(error.message);
  return { rows: (data || []).map((row) => mapRow(row as Record<string, unknown>)), otherNamesReady };
}

let inflight: Promise<void> | null = null;

export const useMediatorStore = create<MediatorStore>()((set, get) => ({
  mediators: [],
  loaded: false,
  otherNamesReady: true,

  ensureLoaded: () => {
    if (get().loaded) return Promise.resolve();
    if (inflight) return inflight;
    inflight = get().refresh().finally(() => { inflight = null; });
    return inflight;
  },

  refresh: async () => {
    const { rows, otherNamesReady } = await fetchRows();
    set({ mediators: rows, loaded: true, otherNamesReady });
  },

  addMediator: async (input) => {
    const supabase = createClient();
    const name = collapseMediatorName(input.name);
    const { data, error } = await supabase
      .from('mediators')
      .insert({
        name,
        name_key: input.nameKey || mediatorNameKey(name),
        phone_normalized: input.phoneNormalized,
        phone_display: input.phoneDisplay || null,
      })
      .select('id, name, name_key, phone_display, phone_normalized')
      .single();
    if (error) throw new Error(error.message);
    const created = { ...mapRow(data as Record<string, unknown>), otherNames: [] };
    set((state) => ({ mediators: [...state.mediators, created].sort((a, b) => a.name.localeCompare(b.name)) }));
    return created;
  },

  updateMediator: async (id, input) => {
    const supabase = createClient();
    const name = collapseMediatorName(input.name);
    const { error } = await supabase
      .from('mediators')
      .update({
        name,
        name_key: input.nameKey || mediatorNameKey(name),
        phone_normalized: input.phoneNormalized,
        phone_display: input.phoneDisplay || null,
      })
      .eq('id', id);
    if (error) throw new Error(error.message);
    set((state) => ({
      mediators: state.mediators
        .map((m) => m.id === id ? {
          ...m,
          name,
          nameKey: input.nameKey || mediatorNameKey(name),
          phoneNormalized: input.phoneNormalized,
          phoneDisplay: input.phoneDisplay,
        } : m)
        .sort((a, b) => a.name.localeCompare(b.name)),
    }));
  },

  addOtherName: async (id, rawName) => {
    const name = collapseMediatorName(rawName);
    const current = get().mediators.find((m) => m.id === id);
    if (!current) throw new Error('This mediator no longer exists. Refresh the page.');
    if (!get().otherNamesReady) throw new Error(OTHER_NAMES_SETUP_MESSAGE);
    const existing = current.otherNames || [];
    if (existing.some((n) => mediatorNameKey(n) === mediatorNameKey(name))) return;
    const next = [...existing, name];
    const supabase = createClient();
    const { error } = await supabase.from('mediators').update({ other_names: next }).eq('id', id);
    if (error) {
      if (OTHER_NAMES_MISSING.test(error.message || '')) {
        set({ otherNamesReady: false });
        throw new Error(OTHER_NAMES_SETUP_MESSAGE);
      }
      throw new Error(error.message);
    }
    set((state) => ({ mediators: state.mediators.map((m) => (m.id === id ? { ...m, otherNames: next } : m)) }));
  },

  removeOtherName: async (id, rawName) => {
    const key = mediatorNameKey(rawName);
    const current = get().mediators.find((m) => m.id === id);
    if (!current) throw new Error('This mediator no longer exists. Refresh the page.');
    const next = (current.otherNames || []).filter((n) => mediatorNameKey(n) !== key);
    const supabase = createClient();
    const { error } = await supabase.from('mediators').update({ other_names: next }).eq('id', id);
    if (error) throw new Error(error.message);
    set((state) => ({ mediators: state.mediators.map((m) => (m.id === id ? { ...m, otherNames: next } : m)) }));
  },

  deleteMediator: async (id) => {
    const supabase = createClient();
    const { error } = await supabase.from('mediators').delete().eq('id', id);
    if (error) throw new Error(error.message);
    set((state) => ({ mediators: state.mediators.filter((m) => m.id !== id) }));
  },
}));
