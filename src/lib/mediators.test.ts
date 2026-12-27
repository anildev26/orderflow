import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { contactForOrder, filterMediators, foldableMediator, followUpMediatorPhone, mediatorSuggestionTree, mergeMediatorSuggestions, otherNameError, otherNameSuggestions, planMediatorSave, settingsSaveError, type MediatorRecord } from './mediators.ts';

const anil: MediatorRecord = {
  id: '1',
  name: 'Anil Sahu',
  nameKey: 'anil sahu',
  phoneDisplay: '+91 98765 43210',
  phoneNormalized: '919876543210',
};
const yash: MediatorRecord = {
  id: '2',
  name: 'Yash',
  nameKey: 'yash',
  phoneDisplay: '',
  phoneNormalized: '',
};

describe('settingsSaveError', () => {
  it('blocks the same name and number', () => {
    assert.equal(settingsSaveError([anil], ' anil   sahu ', '919876543210'), 'Already in your mediators');
  });

  it('blocks a number already saved under another name', () => {
    assert.equal(
      settingsSaveError([anil], 'Other', '919876543210'),
      'This number is already saved as Anil Sahu',
    );
  });

  it('allows the same name with a different number', () => {
    assert.equal(settingsSaveError([anil], 'Anil Sahu', '919000011122'), null);
  });

  it('ignores the row being edited', () => {
    assert.equal(settingsSaveError([anil], 'Anil Sahu', '919876543210', '1'), null);
  });
});

describe('planMediatorSave', () => {
  it('links an existing name and number without inserting', () => {
    const plan = planMediatorSave({
      name: 'Anil sahu',
      phoneInput: '+91-98765-43210',
      saveToList: true,
      pickedId: null,
      list: [anil, yash],
    });
    assert.equal(plan.action, 'link');
    if (plan.action === 'link') assert.equal(plan.mediator.id, '1');
  });

  it('blocks a number saved under a different name when saving to the list', () => {
    const plan = planMediatorSave({
      name: 'Shop',
      phoneInput: '9876543210',
      saveToList: true,
      pickedId: null,
      list: [anil],
    });
    assert.equal(plan.action, 'blocked');
  });

  it('stores the number on the order only when save is unchecked', () => {
    const plan = planMediatorSave({
      name: 'Shop',
      phoneInput: '9876543210',
      saveToList: false,
      pickedId: null,
      list: [anil],
    });
    assert.deepEqual(plan, { action: 'order-only', name: 'Shop', phone: '919876543210' });
  });

  it('allows the same name with another number', () => {
    const plan = planMediatorSave({
      name: 'Anil Sahu',
      phoneInput: '9000011122',
      saveToList: true,
      pickedId: null,
      list: [anil],
    });
    assert.equal(plan.action, 'create');
  });

  it('keeps a picked contact linked when nothing changed', () => {
    const plan = planMediatorSave({
      name: 'Anil Sahu',
      phoneInput: '+91 98765 43210',
      saveToList: false,
      pickedId: '1',
      list: [anil],
    });
    assert.equal(plan.action, 'link');
  });
});

const saloni: MediatorRecord = {
  id: '3',
  name: 'Saloni Selvan',
  nameKey: 'saloni selvan',
  phoneDisplay: '+91 98765 43210',
  phoneNormalized: '919876543210',
};
const saloniOther: MediatorRecord = {
  id: '4',
  name: 'Saloni Selvan',
  nameKey: 'saloni selvan',
  phoneDisplay: '+91 90000 11122',
  phoneNormalized: '919000011122',
};

describe('followUpMediatorPhone', () => {
  it('uses the linked mediator number, adding 91 when it is only 10 digits', () => {
    const tenDigit: MediatorRecord = { ...anil, id: 'linked', phoneNormalized: '9876543210' };
    assert.equal(followUpMediatorPhone({ mediatorId: 'linked', mediatorName: 'Someone else' }, [tenDigit, yash]), '919876543210');
  });

  it('matches a saved name when the order is not linked', () => {
    assert.equal(followUpMediatorPhone({ mediatorId: null, mediatorName: '  ANIL   sahu ' }, [yash, anil]), '919876543210');
  });

  it('returns null when the saved mediator has no number', () => {
    assert.equal(followUpMediatorPhone({ mediatorId: '2', mediatorName: 'Yash' }, [yash]), null);
    assert.equal(followUpMediatorPhone({ mediatorId: null, mediatorName: 'Unknown' }, [anil]), null);
  });
});

describe('filterMediators', () => {
  const list = [saloni, yash];

  it('matches a name substring and does not treat a letter query as a phone', () => {
    assert.deepEqual(filterMediators(list, 'sel').map((m) => m.id), ['3']);
    assert.deepEqual(filterMediators(list, '  SAL ').map((m) => m.id), ['3']);
    assert.deepEqual(filterMediators([yash], 'zzz'), []);
  });

  it('matches a phone only when the query contains digits', () => {
    assert.deepEqual(filterMediators(list, '98765').map((m) => m.id), ['3']);
    assert.deepEqual(filterMediators(list, '00000'), []);
  });

  it('returns the full list when the query is empty', () => {
    assert.equal(filterMediators(list, '  ').length, 2);
  });
});

describe('mergeMediatorSuggestions', () => {
  it('prefers the saved contact, including its phone and id', () => {
    const merged = mergeMediatorSuggestions([saloni], ['saloni   selvan', 'Yash']);
    const saved = merged.find((m) => m.nameKey === 'saloni selvan');
    const orderOnly = merged.find((m) => m.nameKey === 'yash');
    assert.equal(saved?.id, '3');
    assert.equal(saved?.phoneDisplay, '+91 98765 43210');
    assert.equal(orderOnly?.id, null);
    assert.equal(orderOnly?.phoneDisplay, '');
    assert.equal(orderOnly?.phoneNormalized, '');
  });

  it('keeps two saved numbers for one name and drops the order copy', () => {
    const merged = mergeMediatorSuggestions([saloni, saloniOther], ['Saloni Selvan']);
    assert.deepEqual(merged.map((m) => m.id), ['4', '3']);
  });

  it('keeps the first spelling of an order-only name', () => {
    const merged = mergeMediatorSuggestions([], ['  YASH  ', 'yash']);
    assert.deepEqual(merged, [{
      id: null,
      name: 'YASH',
      nameKey: 'yash',
      phoneDisplay: '',
      phoneNormalized: '',
    }]);
  });
});

describe('other names', () => {
  const vaish: MediatorRecord = { id: 'v', name: 'Vaishnavi', nameKey: 'vaishnavi', phoneDisplay: '+91 98765 43210', phoneNormalized: '919876543210', otherNames: ['Vaishu'] };
  const akash: MediatorRecord = { id: 'a', name: 'Akash Ravani', nameKey: 'akash ravani', phoneDisplay: '+91 91234 56789', phoneNormalized: '919123456789', otherNames: [] };
  const list = [vaish, akash];

  it('contactForOrder: the linked contact first, then any of its names', () => {
    assert.equal(contactForOrder({ mediatorId: 'a', mediatorName: 'Vaishu' }, list)?.id, 'a');
    assert.equal(contactForOrder({ mediatorName: ' vaishu ' }, list)?.id, 'v');
    assert.equal(contactForOrder({ mediatorName: 'Vaishnavi' }, list)?.id, 'v');
    assert.equal(contactForOrder({ mediatorName: 'Mood Off' }, list), undefined);
    assert.equal(contactForOrder({ mediatorId: 'gone', mediatorName: 'Vaishu' }, list)?.id, 'v');
  });

  it('contactForOrder does not guess a name two contacts share', () => {
    const twin = { ...akash, id: 'b', otherNames: ['Vaishu'] };
    assert.equal(contactForOrder({ mediatorName: 'Vaishu' }, [vaish, twin]), undefined);
  });

  it('otherNameError', () => {
    assert.equal(otherNameError(list, 'a', 'Mood Off'), null);
    assert.equal(otherNameError(list, 'a', 'vaishu'), 'vaishu is already another name of Vaishnavi');
    assert.equal(otherNameError(list, 'a', 'VAISHNAVI'), 'Vaishnavi is already a saved mediator');
    assert.equal(otherNameError(list, 'v', 'Vaishu'), 'Already one of their names');
    assert.equal(otherNameError(list, 'v', 'vaishnavi'), 'That is already the main name');
    assert.equal(otherNameError(list, 'v', '  '), 'Enter a name');
  });

  it('settingsSaveError blocks a main name that is another contact’s other name', () => {
    assert.match(settingsSaveError(list, 'Vaishu', '') || '', /another name of Vaishnavi/);
    assert.match(settingsSaveError(list, 'Vaishu', vaish.phoneNormalized, 'v') || '', /Remove it there first/);
  });

  it('suggestion tree lists other names under their contact', () => {
    const t = mediatorSuggestionTree(list, ['Vaishu', 'Riya'], 'vais');
    assert.deepEqual(t.map((s) => [s.name, s.otherNameOf ?? null]), [['Vaishnavi', null], ['Vaishu', 'Vaishnavi']]);
    // Typing the other name still shows the contact with the name under it.
    const t2 = mediatorSuggestionTree(list, [], 'vaishu');
    assert.deepEqual(t2.map((s) => s.name), ['Vaishnavi', 'Vaishu']);
    assert.equal(t2[1].id, 'v');
    assert.equal(t2[1].phoneDisplay, '+91 98765 43210');
    // A name only seen on orders is still offered.
    assert.deepEqual(mediatorSuggestionTree(list, ['Riya'], 'ri').map((s) => s.name), ['Riya']);
    // By number.
    assert.deepEqual(mediatorSuggestionTree(list, [], '91234').map((s) => s.name), ['Akash Ravani']);
  });

  it('planMediatorSave: picking an other name links with that name', () => {
    const plan = planMediatorSave({ name: 'Vaishu', phoneInput: '98765 43210', saveToList: false, pickedId: 'v', list });
    assert.equal(plan.action, 'link');
    assert.equal(plan.action === 'link' && plan.name, 'Vaishu');
  });

  it('planMediatorSave: a new name confirmed as the same person is added', () => {
    const plan = planMediatorSave({ name: 'Mood Off', phoneInput: '9123456789', saveToList: true, pickedId: null, list, otherNameOfId: 'a' });
    assert.deepEqual(plan.action === 'add-other-name' && [plan.mediator.id, plan.name], ['a', 'Mood Off']);
  });

  it('planMediatorSave: without the confirmation the number is still blocked', () => {
    assert.equal(planMediatorSave({ name: 'Mood Off', phoneInput: '9123456789', saveToList: true, pickedId: null, list }).action, 'blocked');
  });

  it('planMediatorSave: confirmation for another number is ignored', () => {
    assert.equal(planMediatorSave({ name: 'Mood Off', phoneInput: '9000000001', saveToList: true, pickedId: null, list, otherNameOfId: 'a' }).action, 'create');
  });

  it('planMediatorSave: an other name typed with the number links', () => {
    const plan = planMediatorSave({ name: 'vaishu', phoneInput: '+91 98765 43210', saveToList: true, pickedId: null, list });
    assert.equal(plan.action === 'link' && plan.mediator.id, 'v');
  });

  it('planMediatorSave: a saved name typed without a number links to it', () => {
    const plan = planMediatorSave({ name: 'Vaishu', phoneInput: '', saveToList: true, pickedId: null, list });
    assert.equal(plan.action === 'link' && plan.mediator.id, 'v');
  });

  it('followUpMediatorPhone finds the number through an other name', () => {
    assert.equal(followUpMediatorPhone({ mediatorName: 'Vaishu' }, list), '919876543210');
  });
});

describe('adding an other name in Settings', () => {
  const akash: MediatorRecord = { id: 'a', name: 'Akash Ravani', nameKey: 'akash ravani', phoneDisplay: '+91 91234 56789', phoneNormalized: '919123456789', otherNames: [] };
  const mood: MediatorRecord = { id: 'm', name: 'Mood Off', nameKey: 'mood off', phoneDisplay: '', phoneNormalized: '', otherNames: [] };
  const riya: MediatorRecord = { id: 'r', name: 'Riya Deals Group', nameKey: 'riya deals group', phoneDisplay: '+91 99887 76655', phoneNormalized: '919988776655', otherNames: [] };
  const list = [akash, mood, riya];

  it('a separate entry with no number can be folded in', () => {
    assert.equal(foldableMediator(list, 'a', 'mood off')?.id, 'm');
  });
  it('an entry with a number is never folded', () => {
    assert.equal(foldableMediator(list, 'a', 'Riya Deals Group'), undefined);
  });
  it('an entry that already has other names is not folded', () => {
    assert.equal(foldableMediator([akash, { ...mood, otherNames: ['MO'] }], 'a', 'Mood Off'), undefined);
  });
  it('suggests separate entries without a number first, then names from orders', () => {
    const s = otherNameSuggestions(list, 'a', ['Moody Deals', 'Akash Ravani', 'Mood Off', 'Riya Deals Group'], 'mo');
    assert.deepEqual(s, [{ name: 'Mood Off', foldId: 'm' }, { name: 'Moody Deals' }]);
  });
  it('never suggests the mediator itself or names another mediator has', () => {
    const s = otherNameSuggestions(list, 'a', ['akash ravani', 'riya deals group'], '');
    assert.deepEqual(s.map((x) => x.name), ['Mood Off']);
  });
});
