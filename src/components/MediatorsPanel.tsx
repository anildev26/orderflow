'use client';

import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useMediatorStore, OTHER_NAMES_SETUP_MESSAGE } from '@/store/useMediatorStore';
import { normalizeIndianMobile, PHONE_CHECK_MESSAGE } from '@/lib/phone';
import {
  collapseMediatorName,
  contactNameKeys,
  filterMediators,
  foldableMediator,
  mediatorNameKey,
  otherNameError,
  otherNameSuggestions,
  settingsSaveError,
  type MediatorRecord,
} from '@/lib/mediators';
import { toastWithUndo } from '@/app/follow-ups/_components/ui';
import { useOrderContactNames } from '@/hooks/useOrderContactNames';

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

  // Search also finds a mediator by any of their other names.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return mediators;
    const byMain = new Set(filterMediators(mediators, query).map((m) => m.id));
    return mediators.filter((m) => byMain.has(m.id) || (m.otherNames || []).some((n) => n.toLowerCase().includes(q)));
  }, [mediators, query]);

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

  // A separate entry with the same name and no number is waiting for confirmation to be folded in.
  const [foldAsk, setFoldAsk] = useState<{ contactId: string; fold: MediatorRecord } | null>(null);

  const saveOther = async (m: MediatorRecord, confirmedFold = false) => {
    const clean = collapseMediatorName(otherText);
    const fold = foldableMediator(mediators, m.id, clean);
    if (fold && !confirmedFold) {
      setFoldAsk({ contactId: m.id, fold });
      return;
    }
    if (!fold) {
      const error = otherNameError(mediators, m.id, clean);
      if (error) { toast.error(error); return; }
    }
    setBusy(m.id);
    try {
      await addOtherName(m.id, clean);
      setFoldAsk(null);
      setOtherText('');
      setOtherFor(null);
      if (fold) {
        try {
          await deleteMediator(fold.id);
          toast.success(`${clean} is now under ${m.name}. The separate ${fold.name} entry was deleted.`);
        } catch {
          toast.error(`${clean} was added under ${m.name}, but the separate ${fold.name} entry could not be deleted. Delete it from the list.`);
        }
      } else {
        toast.success(`${clean} saved as another name of ${m.name}`);
      }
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
                    <div className="space-y-2">
                      <form
                        className="flex flex-wrap gap-2"
                        onSubmit={(e) => { e.preventDefault(); void saveOther(m); }}
                      >
                        <input
                          autoFocus
                          value={otherText}
                          onChange={(e) => { setOtherText(e.target.value); setFoldAsk(null); }}
                          maxLength={100}
                          autoComplete="off"
                          placeholder={`Another name ${m.name} uses`}
                          aria-label={`Another name for ${m.name}`}
                          className={`${inputClass} flex-1 min-w-[10rem]`}
                        />
                        <button type="submit" disabled={isBusy || !otherText.trim()} className="px-3 py-2 text-xs rounded-lg bg-accent-blue text-white disabled:opacity-50">{isBusy ? 'Saving…' : 'Add'}</button>
                        <button type="button" onClick={() => { setOtherFor(null); setFoldAsk(null); }} className={btnSm}>Cancel</button>
                      </form>
                      {foldAsk?.contactId === m.id ? (
                        <div role="alert" className="rounded-lg border border-accent-blue/30 bg-accent-blue/10 p-3 space-y-2 text-xs">
                          <p className="text-text-primary">
                            <b>{foldAsk.fold.name}</b> is also saved as a separate mediator with no number. Add it under <b>{m.name}</b> and delete the separate entry?
                          </p>
                          <p className="text-text-secondary">Orders keep the name {foldAsk.fold.name} and will show under {m.name}.</p>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => saveOther(m, true)} disabled={isBusy} className="px-3 py-1.5 font-semibold rounded-lg bg-accent-blue text-white disabled:opacity-50">
                              {isBusy ? 'Saving…' : 'Add and delete separate entry'}
                            </button>
                            <button type="button" onClick={() => setFoldAsk(null)} disabled={isBusy} className={btnSm}>Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <OtherNameSuggestionList
                          contactId={m.id}
                          mediators={mediators}
                          query={otherText}
                          onPick={(n) => { setOtherText(n); setFoldAsk(null); }}
                        />
                      )}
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

/**
 * Names to pick from while adding an other name, so it matches an existing
 * entry instead of a new spelling. Rendered only while the add box is open, so
 * the names written on orders are loaded only then.
 */
function OtherNameSuggestionList({
  contactId,
  mediators,
  query,
  onPick,
}: {
  contactId: string;
  mediators: MediatorRecord[];
  query: string;
  onPick: (name: string) => void;
}) {
  const { mediatorNames } = useOrderContactNames();
  const items = useMemo(
    () => otherNameSuggestions(mediators, contactId, mediatorNames, query),
    [mediators, contactId, mediatorNames, query],
  );
  if (items.length === 0) return null;
  return (
    <div>
      <p className="text-[11px] text-text-muted mb-1">Pick an existing name to avoid typing mistakes</p>
      <ul className="rounded-lg border border-dashboard-border divide-y divide-dashboard-border overflow-hidden">
        {items.map((it) => (
          <li key={it.name}>
            <button
              type="button"
              onClick={() => onPick(it.name)}
              className="w-full px-3 py-2 text-left text-sm flex items-center justify-between gap-3 hover:bg-accent-blue/10"
            >
              <span className="break-words min-w-0 text-text-primary">{it.name}</span>
              <span className="text-[11px] text-text-muted flex-shrink-0">{it.foldId ? 'saved mediator · no number' : 'used on orders'}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
