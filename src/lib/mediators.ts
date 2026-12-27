import { formatIndianMobile, isNormalizedIndianMobile, normalizeIndianMobile, whatsappPhoneDigits } from './phone.ts';

export interface MediatorRecord {
  id: string;
  /** Primary name: the first name saved for this number. */
  name: string;
  nameKey: string;
  phoneDisplay: string;
  phoneNormalized: string;
  /** Other names the same person uses on some orders, e.g. "Vaishu" for "Vaishnavi". */
  otherNames?: string[];
}

export const MAX_OTHER_NAMES = 20;

/** Every name of a contact as lookup keys: the primary name first, then the other names. */
export function contactNameKeys(m: Pick<MediatorRecord, 'name' | 'nameKey' | 'otherNames'>): string[] {
  const keys = [m.nameKey || mediatorNameKey(m.name)];
  for (const n of m.otherNames || []) {
    const k = mediatorNameKey(n);
    if (k && !keys.includes(k)) keys.push(k);
  }
  return keys.filter(Boolean);
}

/** True when the name is the contact's primary name or one of its other names. */
export function contactHasName(m: Pick<MediatorRecord, 'name' | 'nameKey' | 'otherNames'>, name: string): boolean {
  const key = mediatorNameKey(name);
  return !!key && contactNameKeys(m).includes(key);
}

/**
 * The saved contact an order belongs to: the linked contact if it still exists,
 * otherwise the one contact whose primary or other name matches the order's
 * name. A name shared by two contacts is not guessed.
 */
export function contactForOrder<T extends Pick<MediatorRecord, 'id' | 'name' | 'nameKey' | 'otherNames'>>(
  order: { mediatorId?: string | null; mediatorName?: string | null },
  list: readonly T[],
): T | undefined {
  if (order.mediatorId) {
    const linked = list.find((m) => m.id === order.mediatorId);
    if (linked) return linked;
  }
  const key = mediatorNameKey(order.mediatorName || '');
  if (!key) return undefined;
  const matches = list.filter((m) => contactNameKeys(m).includes(key));
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * A separate saved entry that is only a name (no number, no other names), so it
 * can be folded into another mediator as an other name and then removed, e.g.
 * a "Mood Off" entry going under "Akash Ravani". Entries with a number are never
 * folded, so no number is lost.
 */
export function foldableMediator<T extends MediatorRecord>(list: readonly T[], contactId: string, name: string): T | undefined {
  const key = mediatorNameKey(name);
  if (!key) return undefined;
  return list.find((m) => m.id !== contactId
    && (m.nameKey || mediatorNameKey(m.name)) === key
    && !m.phoneNormalized
    && (m.otherNames || []).length === 0);
}

export interface OtherNameSuggestion {
  name: string;
  /** Set when the name is a separate saved entry that will be folded in and removed. */
  foldId?: string;
}

/**
 * Names to suggest while adding an other name: separate saved entries without a
 * number first, then names written on orders that no saved mediator has yet.
 */
export function otherNameSuggestions(
  list: readonly MediatorRecord[],
  contactId: string,
  orderNames: readonly string[],
  query: string,
  limit = 6,
): OtherNameSuggestion[] {
  const q = query.trim().toLowerCase();
  const contact = list.find((m) => m.id === contactId);
  const own = new Set(contact ? contactNameKeys(contact) : []);
  const taken = new Set(list.flatMap((m) => contactNameKeys(m)));
  const seen = new Set<string>();
  const out: OtherNameSuggestion[] = [];
  const hit = (n: string) => !q || n.toLowerCase().includes(q);
  for (const m of list) {
    if (m.id === contactId || m.phoneNormalized || (m.otherNames || []).length) continue;
    const key = m.nameKey || mediatorNameKey(m.name);
    if (!key || own.has(key) || seen.has(key) || !hit(m.name)) continue;
    seen.add(key);
    out.push({ name: m.name, foldId: m.id });
  }
  for (const raw of orderNames) {
    const name = collapseMediatorName(raw);
    const key = mediatorNameKey(name);
    if (!key || taken.has(key) || seen.has(key) || !hit(name)) continue;
    seen.add(key);
    out.push({ name });
  }
  return out.slice(0, limit);
}

/** Why a new other name can't be added, or null when it can. */
export function otherNameError(list: readonly MediatorRecord[], contactId: string, name: string): string | null {
  const clean = collapseMediatorName(name);
  const key = mediatorNameKey(clean);
  if (!key) return 'Enter a name';
  if (clean.length > 100) return 'Use 100 characters or fewer';
  const contact = list.find((m) => m.id === contactId);
  if (!contact) return 'This mediator no longer exists. Refresh the page.';
  if (contactNameKeys(contact).includes(key)) {
    return (contact.nameKey || mediatorNameKey(contact.name)) === key ? 'That is already the main name' : 'Already one of their names';
  }
  if ((contact.otherNames || []).length >= MAX_OTHER_NAMES) return `Up to ${MAX_OTHER_NAMES} other names per mediator`;
  const other = list.find((m) => m.id !== contactId && contactNameKeys(m).includes(key));
  if (other) {
    return (other.nameKey || mediatorNameKey(other.name)) === key
      ? `${other.name} is already a saved mediator`
      : `${clean} is already another name of ${other.name}`;
  }
  return null;
}

export function collapseMediatorName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function mediatorNameKey(name: string): string {
  return collapseMediatorName(name).toLowerCase();
}

export interface MediatorSuggestion {
  id: string | null;
  name: string;
  nameKey: string;
  phoneDisplay: string;
  phoneNormalized: string;
  /** Set on an "other name" row: the primary name it belongs to. */
  otherNameOf?: string;
}

/**
 * Suggestions shown while typing, as a tree: each saved contact whose primary
 * name, other name or number matches, followed by its other names; then names
 * only seen on orders. Other names are listed under their contact even when
 * only the other name matched, so "Vaishu" shows "Vaishnavi" with "Vaishu" below.
 */
export function mediatorSuggestionTree(
  saved: readonly MediatorRecord[],
  orderNames: readonly string[],
  query: string,
): MediatorSuggestion[] {
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const all = mergeMediatorSuggestions([...saved], [...orderNames]);
  const allSavedKeys = new Set(saved.flatMap((m) => contactNameKeys(m)));
  const out: MediatorSuggestion[] = [];
  for (const s of all) {
    if (s.id) {
      const m = saved.find((x) => x.id === s.id);
      const others = m?.otherNames || [];
      const nameHit = !q || s.name.toLowerCase().includes(q) || others.some((n) => n.toLowerCase().includes(q));
      const phoneHit = digits.length > 0 && s.phoneNormalized.includes(digits);
      if (!nameHit && !phoneHit) continue;
      out.push(s);
      for (const n of others) {
        const name = collapseMediatorName(n);
        if (!name) continue;
        out.push({ id: s.id, name, nameKey: mediatorNameKey(name), phoneDisplay: s.phoneDisplay, phoneNormalized: s.phoneNormalized, otherNameOf: s.name });
      }
    } else {
      // A name from old orders that is now another name of a contact is shown under that contact instead.
      if (allSavedKeys.has(s.nameKey)) continue;
      if (q && !s.name.toLowerCase().includes(q)) continue;
      out.push(s);
    }
  }
  return out;
}

// Saved rows win over the same name on an order, and keep their phone and id.
// The same name with two saved numbers stays as two rows. orderNames should be
// newest first so the first spelling of an order-only name is the one shown.
export function mergeMediatorSuggestions(saved: MediatorRecord[], orderNames: string[]): MediatorSuggestion[] {
  const savedKeys = new Set(saved.map((mediator) => mediator.nameKey || mediatorNameKey(mediator.name)));
  const fromSaved: MediatorSuggestion[] = saved
    .map((mediator) => ({
      id: mediator.id,
      name: mediator.name,
      nameKey: mediator.nameKey || mediatorNameKey(mediator.name),
      phoneDisplay: mediator.phoneDisplay || '',
      phoneNormalized: mediator.phoneNormalized || '',
    }))
    .filter((mediator) => mediator.nameKey);

  const seen = new Set<string>();
  const fromOrders: MediatorSuggestion[] = [];
  for (const raw of orderNames) {
    const name = collapseMediatorName(raw);
    const nameKey = mediatorNameKey(name);
    if (!nameKey || savedKeys.has(nameKey) || seen.has(nameKey)) continue;
    seen.add(nameKey);
    fromOrders.push({
      id: null,
      name,
      nameKey,
      phoneDisplay: '',
      phoneNormalized: '',
    });
  }

  return [...fromSaved, ...fromOrders].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    || a.phoneNormalized.localeCompare(b.phoneNormalized));
}

export function filterMediators<T extends { name: string; phoneNormalized?: string }>(list: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  const digits = q.replace(/\D/g, '');
  return list.filter((item) => {
    if (item.name.toLowerCase().includes(q)) return true;
    return digits.length > 0 && (item.phoneNormalized || '').includes(digits);
  });
}

export function settingsSaveError(
  list: MediatorRecord[],
  name: string,
  phoneNormalized: string,
  ignoreId?: string,
): string | null {
  const key = mediatorNameKey(name);
  if (!key) return 'Enter a name';
  const others = list.filter((m) => m.id !== ignoreId);
  const self = ignoreId ? list.find((m) => m.id === ignoreId) : undefined;
  if (self && (self.otherNames || []).some((n) => mediatorNameKey(n) === key)) {
    return `${collapseMediatorName(name)} is one of this mediator's other names. Remove it there first.`;
  }
  const otherNameOwner = others.find((m) => (m.otherNames || []).some((n) => mediatorNameKey(n) === key));
  if (otherNameOwner) return `${collapseMediatorName(name)} is already saved as another name of ${otherNameOwner.name}`;
  if (others.some((m) => m.nameKey === key && m.phoneNormalized === phoneNormalized)) {
    return 'Already in your mediators';
  }
  if (phoneNormalized) {
    const taken = others.find((m) => m.phoneNormalized === phoneNormalized);
    if (taken) return `This number is already saved as ${taken.name}`;
  }
  return null;
}

export type MediatorPlan =
  | { action: 'clear' }
  | { action: 'invalid' }
  | { action: 'order-only'; name: string; phone: string | null }
  /** Link the order to a saved contact. `name` is the name written on this order (primary or other name). */
  | { action: 'link'; mediator: MediatorRecord; name: string }
  /** Save `name` as another name of `mediator`, then link the order to it. */
  | { action: 'add-other-name'; mediator: MediatorRecord; name: string }
  | { action: 'create'; name: string; nameKey: string; phoneNormalized: string; phoneDisplay: string }
  | { action: 'blocked'; mediator: MediatorRecord };

export function planMediatorSave(args: {
  name: string;
  phoneInput: string;
  saveToList: boolean;
  pickedId: string | null;
  list: MediatorRecord[];
  /** The user said this name is another name of this saved contact (same number). */
  otherNameOfId?: string | null;
}): MediatorPlan {
  const name = collapseMediatorName(args.name);
  if (!name) return { action: 'clear' };
  const phone = normalizeIndianMobile(args.phoneInput);
  if (!phone.ok) return { action: 'invalid' };
  const phoneNormalized = phone.empty ? '' : phone.normalized;
  const phoneDisplay = phone.empty ? '' : phone.display;
  const key = mediatorNameKey(name);

  const picked = args.pickedId ? args.list.find((m) => m.id === args.pickedId) : undefined;
  if (picked && contactHasName(picked, name) && picked.phoneNormalized === phoneNormalized) {
    return { action: 'link', mediator: picked, name };
  }

  if (args.otherNameOfId) {
    const owner = args.list.find((m) => m.id === args.otherNameOfId);
    if (owner && owner.phoneNormalized && owner.phoneNormalized === phoneNormalized) {
      if (contactHasName(owner, name)) return { action: 'link', mediator: owner, name };
      const clash = args.list.find((m) => m.id !== owner.id && contactNameKeys(m).includes(key));
      if (!clash) return { action: 'add-other-name', mediator: owner, name };
    }
  }

  if (!args.saveToList) {
    return { action: 'order-only', name, phone: phoneNormalized || null };
  }

  const exact = args.list.find((m) => m.phoneNormalized === phoneNormalized && contactHasName(m, name));
  if (exact) return { action: 'link', mediator: exact, name };

  // A saved name (primary or other) typed without a number links to that contact,
  // when only one contact has that name.
  if (!phoneNormalized) {
    const named = args.list.filter((m) => contactNameKeys(m).includes(key));
    if (named.length === 1) return { action: 'link', mediator: named[0], name };
  }

  if (phoneNormalized) {
    const taken = args.list.find((m) => m.phoneNormalized === phoneNormalized);
    if (taken) return { action: 'blocked', mediator: taken };
  }

  return { action: 'create', name, nameKey: key, phoneNormalized, phoneDisplay };
}

export function sameNameOtherNumbers(
  list: MediatorRecord[],
  name: string,
  phoneNormalized: string,
): MediatorRecord[] {
  const key = mediatorNameKey(name);
  if (!key) return [];
  return list.filter((m) => m.nameKey === key && m.phoneNormalized !== phoneNormalized);
}

/**
 * Phone digits for a refund follow-up, from a saved mediator only.
 * A linked id wins when that row has a number. Otherwise the same normalized
 * name with a number is used. Order text alone is not enough.
 */
export function followUpMediatorPhone(
  order: { mediatorId?: string | null; mediatorName?: string | null },
  list: Pick<MediatorRecord, 'id' | 'name' | 'nameKey' | 'phoneNormalized' | 'otherNames'>[],
): string | null {
  if (order.mediatorId) {
    const linked = list.find((mediator) => mediator.id === order.mediatorId);
    const linkedPhone = linked ? whatsappPhoneDigits(linked.phoneNormalized) : null;
    if (linkedPhone) return linkedPhone;
  }
  const key = mediatorNameKey(order.mediatorName || '');
  if (!key) return null;
  const named = list.find((mediator) =>
    (mediator.nameKey || mediatorNameKey(mediator.name)) === key && whatsappPhoneDigits(mediator.phoneNormalized))
    ?? list.find((mediator) =>
      (mediator.otherNames || []).some((n) => mediatorNameKey(n) === key) && whatsappPhoneDigits(mediator.phoneNormalized));
  return named ? whatsappPhoneDigits(named.phoneNormalized) : null;
}

export function orderChatPhone(
  order: { mediatorId?: string | null; mediatorPhone?: string | null },
  list: MediatorRecord[],
): string | null {
  if (order.mediatorId) {
    const linked = list.find((m) => m.id === order.mediatorId);
    if (linked && isNormalizedIndianMobile(linked.phoneNormalized)) return linked.phoneNormalized;
  }
  if (isNormalizedIndianMobile(order.mediatorPhone)) return order.mediatorPhone;
  return null;
}

export function phoneInputFromStored(normalized: string | null | undefined, display?: string | null): string {
  if (display && display.trim()) return display;
  return formatIndianMobile(normalized);
}
