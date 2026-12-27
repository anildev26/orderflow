import { planMediatorSave, type MediatorRecord } from './mediators';
import { PHONE_CHECK_MESSAGE } from './phone';

export interface SavedMediatorLink {
  name: string;
  mediatorId: string | null;
  mediatorPhone: string | null;
}

export async function commitMediatorDraft(args: {
  name: string;
  phoneInput: string;
  saveToList: boolean;
  pickedId: string | null;
  list: MediatorRecord[];
  create: (input: { name: string; nameKey: string; phoneNormalized: string; phoneDisplay: string }) => Promise<MediatorRecord>;
  /** The user said this name belongs to this saved contact. */
  otherNameOfId?: string | null;
  /** Saves another name on a contact (needed with otherNameOfId). */
  addOtherName?: (id: string, name: string) => Promise<void>;
}): Promise<SavedMediatorLink> {
  const plan = planMediatorSave(args);
  if (plan.action === 'invalid') throw new Error(PHONE_CHECK_MESSAGE);
  if (plan.action === 'clear') return { name: '', mediatorId: null, mediatorPhone: null };
  if (plan.action === 'order-only') return { name: plan.name, mediatorId: null, mediatorPhone: plan.phone };
  if (plan.action === 'link') {
    // The order keeps the name written on it, which may be one of the contact's other names.
    return {
      name: plan.name,
      mediatorId: plan.mediator.id,
      mediatorPhone: plan.mediator.phoneNormalized || null,
    };
  }
  if (plan.action === 'add-other-name') {
    if (!args.addOtherName) throw new Error('Could not save the other name. Refresh the page and try again.');
    await args.addOtherName(plan.mediator.id, plan.name);
    return {
      name: plan.name,
      mediatorId: plan.mediator.id,
      mediatorPhone: plan.mediator.phoneNormalized || null,
    };
  }
  if (plan.action === 'blocked') {
    throw new Error(`This number is already saved as ${plan.mediator.name} in your mediators`);
  }
  const created = await args.create(plan);
  return {
    name: created.name,
    mediatorId: created.id,
    mediatorPhone: created.phoneNormalized || null,
  };
}
