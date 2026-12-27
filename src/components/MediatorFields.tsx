'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMediatorStore } from '@/store/useMediatorStore';
import { normalizeIndianMobile, PHONE_CHECK_MESSAGE } from '@/lib/phone';
import {
  contactHasName,
  contactNameKeys,
  mediatorNameKey,
  mediatorSuggestionTree,
  sameNameOtherNumbers,
  type MediatorSuggestion,
} from '@/lib/mediators';
import { useOrderContactNames } from '@/hooks/useOrderContactNames';
import { handleSuggestionKeyDown, NameSuggestionList, suggestionOptionKey, useDelayedSuggestionClose } from '@/components/NameSuggestionList';
import { shouldShowNameSuggestions } from '@/lib/suggestionList';

export interface MediatorFieldValue {
  name: string;
  phoneInput: string;
  mediatorId: string | null;
  saveToList: boolean;
  /**
   * Set when the user confirmed the name is another name of this saved
   * contact (same number). On save the name is added under that contact.
   */
  otherNameOfId?: string | null;
}

export function MediatorFields({
  tone,
  value,
  onChange,
  idPrefix = 'mediator',
}: {
  tone: 'form' | 'dashboard';
  value: MediatorFieldValue;
  onChange: (next: MediatorFieldValue) => void;
  idPrefix?: string;
}) {
  const mediators = useMediatorStore((s) => s.mediators);
  const ensureLoaded = useMediatorStore((s) => s.ensureLoaded);
  const otherNamesReady = useMediatorStore((s) => s.otherNamesReady);
  const { mediatorNames } = useOrderContactNames();
  const [suggesting, setSuggesting] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [browseQuery, setBrowseQuery] = useState('');
  const [nav, setNav] = useState({ name: '', index: -1 });
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => { void ensureLoaded(); }, [ensureLoaded]);

  useEffect(() => {
    if (!suggesting && !browsing) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setSuggesting(false);
        setBrowsing(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [suggesting, browsing]);

  // Saved mediators with their other names listed under them, then names seen only on orders.
  const filtered = useMemo(
    () => mediatorSuggestionTree(mediators, mediatorNames, value.name),
    [mediators, mediatorNames, value.name],
  );
  const savedMatches = useMemo(
    () => mediatorSuggestionTree(mediators, [], browseQuery),
    [mediators, browseQuery],
  );
  const toItem = (s: MediatorSuggestion) => ({
    key: s.otherNameOf ? `${s.id}-other-${s.nameKey.replace(/[^a-z0-9]+/gi, '-')}` : suggestionOptionKey(s.id, s.nameKey),
    name: s.name,
    phoneDisplay: s.phoneDisplay,
    child: !!s.otherNameOf,
    note: s.otherNameOf ? `other name of ${s.otherNameOf}` : undefined,
  });
  const activeIndex = nav.name === value.name && nav.index >= 0 && nav.index < filtered.length ? nav.index : -1;
  const showList = shouldShowNameSuggestions(value.name, filtered.length, suggesting);

  const parsed = normalizeIndianMobile(value.phoneInput);
  const phoneNormalized = parsed.ok && !parsed.empty ? parsed.normalized : '';
  const picked = value.mediatorId ? mediators.find((m) => m.id === value.mediatorId) : undefined;
  const unchangedPick = !!picked
    && contactHasName(picked, value.name)
    && picked.phoneNormalized === phoneNormalized;
  // The number belongs to a saved mediator saved under another name.
  const numberOwner = !unchangedPick && value.name.trim() && parsed.ok && !parsed.empty
    ? mediators.find((m) => m.phoneNormalized === phoneNormalized && !contactHasName(m, value.name))
    : undefined;
  const confirmedOther = numberOwner && value.otherNameOfId === numberOwner.id ? numberOwner : undefined;
  // Another saved mediator already uses this name: it can't also be this one's other name.
  const nameTakenElsewhere = numberOwner
    ? mediators.some((m) => m.id !== numberOwner.id && contactNameKeys(m).includes(mediatorNameKey(value.name)))
    : false;
  const canAskSamePerson = !!numberOwner && otherNamesReady && !nameTakenElsewhere;
  const askSamePerson = canAskSamePerson && value.saveToList && !confirmedOther;
  const blocked = numberOwner && value.saveToList && !canAskSamePerson ? numberOwner : undefined;
  const otherNumbers = useMemo(
    () => (!numberOwner && !unchangedPick ? sameNameOtherNumbers(mediators, value.name, phoneNormalized) : []),
    [numberOwner, unchangedPick, mediators, value.name, phoneNormalized],
  );

  const label = tone === 'form'
    ? 'block text-sm font-semibold text-form-label mb-1'
    : 'block text-xs font-semibold text-text-secondary mb-1.5';
  const input = tone === 'form'
    ? 'w-full bg-form-input-bg border border-form-border rounded-lg px-4 py-2.5 text-form-text placeholder-form-placeholder focus:ring-2 focus:ring-accent-blue outline-none transition'
    : 'w-full bg-dashboard-bg border border-dashboard-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:ring-2 focus:ring-accent-blue outline-none transition';

  const closeSuggestions = () => {
    setSuggesting(false);
    setNav({ name: value.name, index: -1 });
  };
  const dismissSuggestions = useDelayedSuggestionClose(closeSuggestions);

  const openSuggestions = () => {
    setBrowsing(false);
    setSuggesting(true);
  };

  const toggleBrowse = () => {
    setSuggesting(false);
    setNav({ name: value.name, index: -1 });
    setBrowseQuery('');
    setBrowsing((current) => !current);
  };

  const pick = (suggestion: MediatorSuggestion) => {
    if (suggestion.id) {
      // A saved mediator or one of their other names: the order gets the name picked, linked to the contact.
      onChange({
        name: suggestion.name,
        phoneInput: suggestion.phoneDisplay || '',
        mediatorId: suggestion.id,
        saveToList: false,
        otherNameOfId: null,
      });
    } else {
      onChange({
        name: suggestion.name,
        phoneInput: '',
        mediatorId: null,
        saveToList: true,
        otherNameOfId: null,
      });
    }
    dismissSuggestions.cancel();
    closeSuggestions();
    setBrowsing(false);
  };

  const move = (direction: 1 | -1) => {
    setNav((current) => {
      const length = filtered.length;
      if (length === 0) return { name: value.name, index: -1 };
      const index = current.name === value.name && current.index >= 0 && current.index < length ? current.index : -1;
      const next = direction > 0
        ? (index < 0 ? 0 : (index + 1) % length)
        : (index <= 0 ? length - 1 : index - 1);
      return { name: value.name, index: next };
    });
  };

  return (
    <div ref={rootRef}>
      <label className={label} htmlFor={`${idPrefix}-name`}>
        Mediator Name {tone === 'form' ? <span className="text-accent-red">*</span> : null}
      </label>
      <input
        id={`${idPrefix}-name`}
        type="text"
        value={value.name}
        maxLength={100}
        placeholder="Type mediator name"
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={showList ? `${idPrefix}-suggestions` : undefined}
        aria-autocomplete="list"
        aria-activedescendant={showList && activeIndex >= 0 ? `${idPrefix}-option-${toItem(filtered[activeIndex]).key}` : undefined}
        className={input}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next instanceof Element && next.closest('[data-suggestion-list]')) return;
          dismissSuggestions.schedule();
        }}
        onChange={(e) => {
          const nextName = e.target.value;
          onChange({ ...value, name: nextName, mediatorId: null, saveToList: true, otherNameOfId: null });
          if (nextName.trim()) openSuggestions();
          else closeSuggestions();
        }}
        onKeyDown={(e) => handleSuggestionKeyDown(e, {
          open: showList,
          count: filtered.length,
          activeIndex: activeIndex,
          close: closeSuggestions,
          move,
          pickActive: () => { if (activeIndex >= 0) pick(filtered[activeIndex]); },
        })}
      />
      {showList && (
        <NameSuggestionList
          idPrefix={idPrefix}
          tone={tone}
          activeIndex={activeIndex}
          items={filtered.map(toItem)}
          onGestureStart={dismissSuggestions.onGestureStart}
          onGestureEnd={dismissSuggestions.onGestureEnd}
          onPick={(index) => {
            dismissSuggestions.cancel();
            pick(filtered[index]);
          }}
        />
      )}
      <button type="button" onClick={toggleBrowse} aria-expanded={browsing} className="mt-1.5 text-xs font-medium text-accent-blue hover:underline">
        Choose from my mediators
      </button>
      {browsing && (
        <div className={`mt-2 rounded-lg border overflow-hidden ${tone === 'form' ? 'border-form-border bg-form-input-bg' : 'border-dashboard-border bg-dashboard-bg'}`}>
          <input
            type="text"
            value={browseQuery}
            onChange={(e) => setBrowseQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setBrowsing(false);
              }
            }}
            placeholder="Search name or number"
            className={`${input} rounded-none border-0 border-b ${tone === 'form' ? 'border-form-border' : 'border-dashboard-border'}`}
          />
          {savedMatches.length === 0 ? (
            <p className="px-3 py-2 text-xs text-text-muted">No saved mediators</p>
          ) : (
            <NameSuggestionList
              idPrefix={`${idPrefix}-saved`}
              tone={tone}
              framed={false}
              activeIndex={savedMatches.findIndex((s) => s.id === value.mediatorId && s.nameKey === mediatorNameKey(value.name))}
              items={savedMatches.map(toItem)}
              onPick={(index) => pick(savedMatches[index])}
            />
          )}
        </div>
      )}

      <label className={`${label} mt-3`} htmlFor={`${idPrefix}-phone`}>
        Mediator WhatsApp number <span className="font-normal text-text-muted">optional</span>
      </label>
      <input
        id={`${idPrefix}-phone`}
        type="tel"
        value={value.phoneInput}
        placeholder="10-digit mobile"
        className={input}
        onChange={(e) => onChange({
          ...value,
          phoneInput: e.target.value,
          mediatorId: null,
          saveToList: value.mediatorId ? true : value.saveToList,
          otherNameOfId: null,
        })}
      />
      {!parsed.ok && <p className="text-xs text-accent-red mt-1">{PHONE_CHECK_MESSAGE}</p>}

      {!unchangedPick && !confirmedOther && (
        <label className="mt-2 flex items-center gap-2 text-xs text-text-secondary">
          <input
            type="checkbox"
            checked={value.saveToList}
            onChange={(e) => onChange({ ...value, saveToList: e.target.checked })}
            className="w-4 h-4 text-accent-blue"
          />
          Save to my mediators
        </label>
      )}

      {blocked && value.saveToList && (
        <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-400">
          <p>This number is already saved as {blocked.name} in your mediators</p>
          <button type="button" onClick={() => pick({
            id: blocked.id,
            name: blocked.name,
            nameKey: blocked.nameKey,
            phoneDisplay: blocked.phoneDisplay,
            phoneNormalized: blocked.phoneNormalized,
          })} className="mt-1 font-semibold text-accent-blue hover:underline">
            Use {blocked.name}
          </button>
        </div>
      )}
      {askSamePerson && numberOwner && (
        <div role="group" aria-label="Same person?" className="mt-2 rounded-lg border border-accent-blue/30 bg-accent-blue/10 px-3 py-2.5 text-xs text-text-secondary space-y-2">
          <p>
            This number is saved as <b className="text-text-primary">{numberOwner.name}</b>. Is it the same person, using the name{' '}
            <b className="text-text-primary">{value.name.trim()}</b> on this order?
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onChange({ ...value, otherNameOfId: numberOwner.id })}
              className="px-3 py-1.5 rounded-lg bg-accent-blue text-white font-semibold"
            >
              Yes, add {value.name.trim()} under {numberOwner.name}
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...value, saveToList: false, otherNameOfId: null })}
              className="px-3 py-1.5 rounded-lg border border-dashboard-border bg-dashboard-card text-text-secondary font-semibold"
            >
              No, different person
            </button>
          </div>
        </div>
      )}
      {confirmedOther && (
        <div className="mt-2 rounded-lg border border-accent-green/30 bg-accent-green/10 px-3 py-2 text-xs text-accent-green space-y-1">
          <p className="font-semibold">✓ {value.name.trim()} will be saved as another name of {confirmedOther.name}</p>
          <p className="text-text-secondary">This order keeps the name {value.name.trim()} and uses {confirmedOther.name}&apos;s number. You can see it in Account Settings → Mediators.</p>
          <button type="button" onClick={() => onChange({ ...value, otherNameOfId: null })} className="font-semibold text-accent-blue hover:underline">
            Change
          </button>
        </div>
      )}
      {!numberOwner && otherNumbers.length > 0 && (
        <p className="text-xs text-text-muted mt-1">You also have {otherNumbers[0].name} with another number.</p>
      )}
    </div>
  );
}

export function mediatorFieldsFromOrder(order: {
  mediatorName: string;
  mediatorPhone?: string | null;
  mediatorId?: string | null;
}, saveToList: boolean): MediatorFieldValue {
  return {
    name: order.mediatorName || '',
    phoneInput: order.mediatorPhone ? (order.mediatorPhone.startsWith('91') && order.mediatorPhone.length === 12
      ? `+91 ${order.mediatorPhone.slice(2, 7)} ${order.mediatorPhone.slice(7)}`
      : order.mediatorPhone) : '',
    mediatorId: order.mediatorId ?? null,
    saveToList,
    otherNameOfId: null,
  };
}
