'use client';

import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useMediatorStore, OTHER_NAMES_SETUP_MESSAGE } from '@/store/useMediatorStore';
import { useOrderStore } from '@/store/useOrderStore';
import { normalizeIndianMobile, PHONE_CHECK_MESSAGE } from '@/lib/phone';
import {
  collapseMediatorName,
  contactForOrder,
  contactNameKeys,
  filterMediators,
  mediatorNameKey,
  otherNameError,
  settingsSaveError,
  type MediatorRecord,
} from '@/lib/mediators';
import { toastWithUndo } from '@/app/follow-ups/_components/ui';

const btnSm = 'px-2.5 py-1.5 text-xs rounded-lg border border-dashboard-border bg-dashboard-bg text-text-secondary';

export default function MediatorsPanel() {
  const mediators = useMediatorStore((s) => s.mediators);
  const ensureLoaded = useMediatorStore((s) => s.ensureLoaded);
  const addMediator = useMediatorStore((s) => s.addMediator);
  const updateMediator = useMediatorStore((s) => s.updateMediator);
  const deleteMediator = useMediatorStore((s) => s.deleteMediator);
  const addOtherName = useMediatorStore((s) => s.addOtherName);
  const removeOtherName = useMediatorStore((s) => s.removeOtherName);
  const otherNamesReady = useMediatorStore((s) => s.otherNamesReady);
  const orders = useOrderStore((s) => s.orders);
  const ordersReady = useOrderStore((s) => s.initialized);
  const fetchOrders = useOrderStore((s) => s.fetchOrders);
  const linkOrdersToMediator = useOrderStore((s) => s.linkOrdersToMediator);

  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [keepOldName, setKeepOldName] = useState(true);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [otherFor, setOtherFor] = useState<string | null>(null);
  const [otherText, setOtherText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => { void ensureLoaded(); }, [ensureLoaded]);
  // Orders are needed only to offer linking earlier orders; load them in the background.
  useEffect(() => { if (!ordersReady) void fetchOrders(); }, [ordersReady, fetchOrders]);

  // Search also finds a mediator by any of their other names.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return mediators;
    const byMain = new Set(filterMediators(mediators, query).map((m) => m.id));
    return mediators.filter((m) => byMain.has(m.id) || (m.otherNames || []).some((n) => n.toLowerCase().includes(q)));
  }, [mediators, query]);

  // Earlier orders written with one of a mediator's names but not linked to any saved mediator.
  const unlinked = useMemo(() => {
    const map = new Map<string, { ids: string[]; names: string[] }>();
    if (!ordersReady) return map;
    for (const o of orders) {
      if (o.mediatorId || !o.mediatorName?.trim()) continue;
      const c = contactForOrder(o, mediators);
      if (!c) continue;
      const e = map.get(c.id) ?? { ids: [], names: [] };
      e.ids.push(o.id);
      const n = collapseMediatorName(o.mediatorName);
      if (!e.names.some((x) => mediatorNameKey(x) === mediatorNameKey(n))) e.names.push(n);
      map.set(c.id, e);
    }
    return map;
  }, [orders, mediators, ordersReady]);

  const saveNew = async () => {
    const parsed = normalizeIndianMobile(phone);
    if (!parsed.ok) { toast.error(PHONE_CHECK_MESSAGE); return; }
    const phoneNormalized = parsed.empty ? '' : parsed.normalized;
    const message = settingsSaveError(mediators, name, phoneNormalized);
    if (message) { toast.error(message); return; }
    setAdding(true);
    try {
      await addMediator({
        name: collapseMediatorName(name),
        nameKey: mediatorNameKey(name),
        phoneNormalized,
        phoneDisplay: parsed.empty ? '' : parsed.display,
      });
      setName('');
      setPhone('');
      toast.success('Mediator saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setAdding(false);
    }
  };

  const saveEdit = async (m: MediatorRecord) => {
    const parsed = normalizeIndianMobile(editPhone);
    if (!parsed.ok) { toast.error(PHONE_CHECK_MESSAGE); return; }
    const phoneNormalized = parsed.empty ? '' : parsed.normalized;
    const message = settingsSaveError(mediators, editName, phoneNormalized, m.id);
    if (message) { toast.error(message); return; }
    const renamed = mediatorNameKey(editName) !== (m.nameKey || mediatorNameKey(m.name));
    setBusy(m.id);
    try {
      await updateMediator(m.id, {
        name: collapseMediatorName(editName),
        nameKey: mediatorNameKey(editName),
        phoneNormalized,
        phoneDisplay: parsed.empty ? '' : parsed.display,
      });
      // Orders written with the old name keep finding this mediator.
      const oldKey = m.nameKey || mediatorNameKey(m.name);
      const oldNameTaken = mediators.some((x) => x.id !== m.id && contactNameKeys(x).includes(oldKey));
      if (renamed && keepOldName && otherNamesReady && !oldNameTaken) {
        try {
          await addOtherName(m.id, m.name);
        } catch {
          toast.error(`Renamed, but could not keep ${m.name} as another name`);
        }
      }
      setEditingId(null);
      toast.success('Mediator updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update');
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    try {
      await deleteMediator(id);
      setConfirmId(null);
      toast.success('Mediator deleted. Orders keep the name and number.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete');
    }
  };

  const saveOther = async (m: MediatorRecord) => {
    const clean = collapseMediatorName(otherText);
    const error = otherNameError(mediators, m.id, clean);
    if (error) { toast.error(error); return; }
    setBusy(m.id);
    try {
      await addOtherName(m.id, clean);
      setOtherText('');
      setOtherFor(null);
      toast.success(`${clean} saved as another name of ${m.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(null);
    }
  };

  const dropOther = async (m: MediatorRecord, other: string) => {
    setBusy(m.id);
    try {
      await removeOtherName(m.id, other);
      toastWithUndo(`${other} removed. Orders keep that name.`, () => addOtherName(m.id, other));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove');
    } finally {
      setBusy(null);
    }
  };

  const linkEarlier = async (m: MediatorRecord, ids: string[]) => {
    setBusy(m.id);
    try {
      const n = await linkOrdersToMediator(ids, m.id, m.phoneNormalized || null);
      toast.success(`${n} order${n === 1 ? '' : 's'} linked to ${m.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not link the orders');
    } finally {
      setBusy(null);
    }
  };

  const inputClass = 'w-full px-3 py-2.5 bg-dashboard-bg border border-dashboard-border rounded-lg text-sm text-text-primary placeholder-text-muted focus:ring-2 focus:ring-accent-blue outline-none transition';

  return (
    <div className="space-y-4">
      <p className="text-xs text-text-muted">Only you can see this list. It is not shared with other accounts.</p>
      <p className="text-xs text-text-muted">
        One mediator can have other names, for example Vaishnavi and Vaishu. They share one WhatsApp number, and orders keep the name the mediator asked for.
      </p>
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search name, other name or number"
        aria-label="Search mediators"
        className={inputClass}
      />
      <div className="rounded-xl bg-dashboard-card border border-dashboard-border overflow-hidden">
        {visible.length === 0 ? (
          <p className="p-5 text-sm text-text-muted">{query ? 'No mediator matches.' : 'No mediators yet.'}</p>
        ) : visible.map((m) => {
          const others = m.otherNames || [];
          const pending = unlinked.get(m.id);
          const isBusy = busy === m.id;
          return (
            <div key={m.id} className="px-4 py-3 border-b border-dashboard-border last:border-b-0 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                {editingId === m.id ? (
                  <div className="flex-1 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input value={editName} onChange={(e) => setEditName(e.target.value)} aria-label="Main name" className={inputClass} />
                      <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="WhatsApp number" aria-label="WhatsApp number" className={inputClass} />
                    </div>
                    {otherNamesReady && mediatorNameKey(editName) && mediatorNameKey(editName) !== (m.nameKey || mediatorNameKey(m.name)) && (
                      <label className="flex items-center gap-2 text-xs text-text-secondary">
                        <input type="checkbox" checked={keepOldName} onChange={(e) => setKeepOldName(e.target.checked)} className="w-4 h-4" />
                        Keep {m.name} as another name, so older orders still find this mediator
                      </label>
                    )}
                  </div>
                ) : (
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text-primary break-words">{m.name}</p>
                    <p className="text-xs text-text-muted">{m.phoneDisplay || 'No number'}</p>
                  </div>
                )}
                <div className="flex items-center gap-2 flex-shrink-0">
                  {editingId === m.id ? (
                    <>
                      <button type="button" onClick={() => saveEdit(m)} disabled={isBusy} className="px-2.5 py-1.5 text-xs rounded-lg bg-accent-blue text-white disabled:opacity-50">{isBusy ? 'Saving…' : 'Save'}</button>
                      <button type="button" onClick={() => setEditingId(null)} disabled={isBusy} className={btnSm}>Cancel</button>
                    </>
                  ) : confirmId === m.id ? (
                    <>
                      <button type="button" onClick={() => remove(m.id)} className="px-2.5 py-1.5 text-xs rounded-lg bg-red-500/15 text-red-400">Confirm</button>
                      <button type="button" onClick={() => setConfirmId(null)} className={btnSm}>Cancel</button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => { setEditingId(m.id); setEditName(m.name); setEditPhone(m.phoneDisplay || ''); setKeepOldName(true); setConfirmId(null); }}
                        className={btnSm}
                      >
                        Edit
                      </button>
                      <button type="button" onClick={() => setConfirmId(m.id)} className={`${btnSm} text-red-400`}>
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>

              {editingId !== m.id && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-text-muted">Other names</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {others.map((n) => (
                      <span key={n} className="inline-flex items-center gap-1 max-w-full pl-2.5 pr-1 py-0.5 rounded-full bg-dashboard-bg border border-dashboard-border text-xs text-text-secondary">
                        <span className="break-words min-w-0">{n}</span>
                        <button
                          type="button"
                          onClick={() => dropOther(m, n)}
                          disabled={isBusy}
                          aria-label={`Remove other name ${n}`}
                          className="w-6 h-6 rounded-full inline-flex items-center justify-center text-text-muted hover:text-red-400"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                    {otherFor !== m.id && otherNamesReady && (
                      <button type="button" onClick={() => { setOtherFor(m.id); setOtherText(''); }} className="text-xs font-semibold text-accent-blue px-1.5 py-1">
                        + Add name
                      </button>
                    )}
                    {!otherNamesReady && others.length === 0 && <span className="text-[11px] text-text-muted">{OTHER_NAMES_SETUP_MESSAGE}</span>}
                  </div>
                  {otherFor === m.id && (
                    <form
                      className="flex flex-wrap gap-2"
                      onSubmit={(e) => { e.preventDefault(); void saveOther(m); }}
                    >
                      <input
                        autoFocus
                        value={otherText}
                        onChange={(e) => setOtherText(e.target.value)}
                        maxLength={100}
                        placeholder={`Another name ${m.name} uses`}
                        aria-label={`Another name for ${m.name}`}
                        className={`${inputClass} flex-1 min-w-[10rem]`}
                      />
                      <button type="submit" disabled={isBusy || !otherText.trim()} className="px-3 py-2 text-xs rounded-lg bg-accent-blue text-white disabled:opacity-50">{isBusy ? 'Saving…' : 'Add'}</button>
                      <button type="button" onClick={() => setOtherFor(null)} className={btnSm}>Cancel</button>
                    </form>
                  )}
                  {pending && pending.ids.length > 0 && (
                    <div className="rounded-lg border border-accent-blue/30 bg-accent-blue/10 p-3 space-y-2">
                      <p className="text-xs text-text-primary">
                        {pending.ids.length} earlier order{pending.ids.length === 1 ? ' uses' : 's use'} the name {pending.names.join(', ')} and {pending.ids.length === 1 ? 'is' : 'are'} not linked to {m.name}.
                      </p>
                      <p className="text-xs text-text-secondary">
                        Linking only adds {m.name}&apos;s WhatsApp number{m.phoneDisplay ? ` (${m.phoneDisplay})` : ''} to {pending.ids.length === 1 ? 'that order' : 'these orders'}, so follow-ups go to the right person. The mediator name written on each order stays as it is.
                      </p>
                      <button
                        type="button"
                        onClick={() => linkEarlier(m, pending.ids)}
                        disabled={isBusy}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-accent-blue text-white disabled:opacity-50"
                      >
                        {isBusy ? 'Linking…' : `Link ${pending.ids.length} order${pending.ids.length === 1 ? '' : 's'}`}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="rounded-xl bg-dashboard-card border border-dashboard-border p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-text-muted mb-1.5" htmlFor="new-mediator-name">Name</label>
            <input id="new-mediator-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Mediator name" className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-muted mb-1.5" htmlFor="new-mediator-phone">WhatsApp number <span className="font-normal">optional</span></label>
            <input id="new-mediator-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit mobile" className={inputClass} />
          </div>
        </div>
        <button type="button" onClick={saveNew} disabled={adding} className="px-4 py-2.5 bg-accent-blue text-white text-sm font-medium rounded-lg hover:bg-blue-600 transition disabled:opacity-50">
          {adding ? 'Saving...' : 'Add mediator'}
        </button>
      </div>
    </div>
  );
}
