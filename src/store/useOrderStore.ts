import { create } from 'zustand';
import { Order, OrderStatus, OrderPlatform, OrderListFilter, ReminderHistoryEntry } from '@/types/order';
import { createClient } from '@/lib/supabase';
import { todayStr, addDays, effectiveNextReminderDate, snapReminderDate } from '@/lib/followup';
import { getReturnWindow } from '@/lib/returnWindow';
import { isReviewRatingDue } from '@/lib/reviewTiming';
import { isSafeHttpUrl } from '@/lib/urlSafety';
import { PAID_STOP_NOTE, isArchived, previousStatusOf, reopenedReminder } from '@/lib/archive';

interface OrderStore {
  orders: Order[];
  loading: boolean;
  initialized: boolean;
  /** Set when the last load failed; pages show a "Try again" message instead of an empty list. */
  loadError: string | null;
  fetchOrders: () => Promise<void>;
  addOrder: (order: Omit<Order, 'id' | 'createdAt' | 'updatedAt' | 'status'>) => Promise<void>;
  updateOrderStatus: (id: string, status: OrderStatus, extras?: Partial<Order>) => Promise<void>;
  getOrder: (orderId: string) => Order | undefined;
  getActiveOrders: (status?: OrderListFilter, search?: string, searchField?: string, platform?: string, month?: string, today?: string) => Order[];
  getArchivedOrders: (search?: string, platform?: string) => Order[];
  getStats: (platform?: string, today?: string) => {
    totalOrders: number;
    totalAmount: number;
    actualSpent: number;
    refundFormPending: number;
    refundFormFilled: number;
    reviewRatingPending: number;
    archivedOrders: number;
  };
  editOrder: (id: string, updates: Partial<Omit<Order, 'id' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  // ─── Follow-up / reminder actions ───
  getFollowUps: () => Order[];
  getDueFollowUpCount: () => number;
  markContacted: (id: string, nextReminderDate: string, note?: string) => Promise<void>;
  snoozeReminder: (id: string, nextReminderDate: string, note?: string) => Promise<void>;
  stopReminders: (id: string, note?: string) => Promise<void>;
  markPaid: (id: string, paymentReceivedDate: string, paymentBank: string) => Promise<void>;
  restoreFollowUp: (snapshot: Order) => Promise<void>;
  // ─── Archive actions ───
  /** Put a paid or cancelled order back to the status it had before. Returns the order as it was, for Undo. */
  reopenOrder: (id: string) => Promise<Order>;
  /** Fix the paid date or bank of a paid order. */
  editPaymentDetails: (id: string, paymentReceivedDate: string, paymentBank: string) => Promise<void>;
  /**
   * Link earlier orders written with one of a mediator's names (and not linked
   * to any saved mediator yet) to that mediator. Only the link and the
   * mediator's WhatsApp number are added; the name on each order stays as it
   * is. Returns how many orders were linked.
   */
  linkOrdersToMediator: (orderIds: string[], mediatorId: string, mediatorPhone: string | null) => Promise<number>;
  exportData: () => string;
  importData: (jsonString: string) => Promise<boolean>;
  importFromTemplate: (rows: Array<Partial<Order> & { orderId: string }>) => Promise<{
    inserted: number;
    skipped: string[];
    error?: string;
  }>;
}

// Map DB row (snake_case) to Order (camelCase)
function mapDbRow(row: Record<string, unknown>): Order {
  // Handle legacy status values - map old statuses to new ones
  let status = row.status as string;
  if (status === 'paid') status = 'payment_received';
  if (status === 'cancelled') status = 'order_cancelled';
  if (status === 'rating_review_submitted') status = 'review_rating_submitted';
  if (status === 'rating_form_filled' || status === 'review_form_filled') status = 'refund_form_filled';

  return {
    id: row.id as string,
    orderId: row.order_id as string,
    platform: row.platform as OrderPlatform,
    email: (row.email as string) || '',
    brandName: (row.brand_name as string) || '',
    productName: (row.product_name as string) || '',
    orderDate: row.order_date as string,
    totalAmount: Number(row.total_amount) || 0,
    sellerLess: Number(row.seller_less) || 0,
    sellerLessPercent: row.seller_less_percent != null ? Number(row.seller_less_percent) : null,
    commissionAmount: row.commission_amount != null && row.commission_amount !== '' ? Number(row.commission_amount) : null,
    mediatorName: (row.mediator_name as string) || '',
    mediatorId: (row.mediator_id as string) || null,
    mediatorPhone: (row.mediator_phone as string) || null,
    reviewerName: (row.reviewer_name as string) || '',
    orderType: (row.order_type as string) || 'Rating',
    isReplacement: (row.is_replacement as boolean) || false,
    isExchange: (row.is_exchange as boolean) || false,
    exchangeProductName: (row.exchange_product_name as string) || '',
    replacementOrderId: (row.replacement_order_id as string) || '',
    mediatorMessage: (row.mediator_message as string) || '',
    refundFormLink: (row.refund_form_link as string) || undefined,
    status: status as OrderStatus,
    deliveredDate: (row.delivered_date as string) || undefined,
    returnPeriodDays: row.return_period_days != null ? Number(row.return_period_days) : undefined,
    reviewAfterDays: row.review_after_days != null ? Number(row.review_after_days) : null,
    reviewRatingDate: (row.review_rating_date as string) || undefined,
    refundFormFilledDate: (row.refund_form_filled_date as string) || undefined,
    informedMediatorDate: (row.informed_mediator_date as string) || undefined,
    paymentReceivedDate: (row.payment_received_date as string) || (row.payment_date as string) || undefined,
    paymentBank: (row.payment_bank as string) || undefined,
    archivedFromStatus: (row.archived_from_status as OrderStatus) || null,
    archivedAt: (row.archived_at as string) || null,
    isNewOrder: (row.is_new_order as boolean) || false,
    refundTimelineDays: row.refund_timeline_days != null ? Number(row.refund_timeline_days) : undefined,
    nextReminderDate: (row.next_reminder_date as string) || undefined,
    reminderStatus: (row.reminder_status as Order['reminderStatus']) || undefined,
    lastContactedDate: (row.last_contacted_date as string) || undefined,
    reminderCount: row.reminder_count != null ? Number(row.reminder_count) : 0,
    reminderHistory: Array.isArray(row.reminder_history) ? (row.reminder_history as ReminderHistoryEntry[]) : [],
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

function dbToOrder(row: Record<string, unknown>): Order {
  const order = mapDbRow(row);
  return { ...order, nextReminderDate: effectiveNextReminderDate(order) };
}

// Map Order (camelCase) to DB insert (snake_case)
function orderToDb(order: Partial<Order> & { userId?: string }) {
  const result: Record<string, unknown> = {};
  if (order.userId) result.user_id = order.userId;
  if (order.orderId !== undefined) result.order_id = order.orderId;
  if (order.platform !== undefined) result.platform = order.platform;
  if (order.email !== undefined) result.email = order.email;
  if (order.brandName !== undefined) result.brand_name = order.brandName;
  if (order.productName !== undefined) result.product_name = order.productName;
  if (order.orderDate !== undefined) result.order_date = order.orderDate;
  if (order.totalAmount !== undefined) result.total_amount = order.totalAmount;
  if (order.sellerLess !== undefined) result.seller_less = order.sellerLess;
  if (order.sellerLessPercent !== undefined) result.seller_less_percent = order.sellerLessPercent;
  if (order.commissionAmount !== undefined) result.commission_amount = order.commissionAmount;
  if (order.mediatorName !== undefined) result.mediator_name = order.mediatorName;
  if (order.mediatorId !== undefined) result.mediator_id = order.mediatorId;
  if (order.mediatorPhone !== undefined) result.mediator_phone = order.mediatorPhone;
  if (order.reviewerName !== undefined) result.reviewer_name = order.reviewerName;
  if (order.orderType !== undefined) result.order_type = order.orderType;
  if (order.isReplacement !== undefined) result.is_replacement = order.isReplacement;
  if (order.isExchange !== undefined) result.is_exchange = order.isExchange;
  if (order.exchangeProductName !== undefined) result.exchange_product_name = order.exchangeProductName;
  if (order.replacementOrderId !== undefined) result.replacement_order_id = order.replacementOrderId;
  if (order.mediatorMessage !== undefined) result.mediator_message = order.mediatorMessage;
  if (order.refundFormLink !== undefined) result.refund_form_link = isSafeHttpUrl(order.refundFormLink) ? order.refundFormLink : null;
  if (order.status !== undefined) result.status = order.status;
  if (order.deliveredDate !== undefined) result.delivered_date = order.deliveredDate;
  if (order.returnPeriodDays !== undefined) result.return_period_days = order.returnPeriodDays;
  if (order.reviewAfterDays !== undefined) result.review_after_days = order.reviewAfterDays;
  if (order.reviewRatingDate !== undefined) result.review_rating_date = order.reviewRatingDate;
  if (order.refundFormFilledDate !== undefined) result.refund_form_filled_date = order.refundFormFilledDate;
  if (order.informedMediatorDate !== undefined) result.informed_mediator_date = order.informedMediatorDate;
  if (order.paymentReceivedDate !== undefined) result.payment_received_date = order.paymentReceivedDate;
  if (order.paymentBank !== undefined) result.payment_bank = order.paymentBank;
  if (order.isNewOrder !== undefined) result.is_new_order = order.isNewOrder;
  if (order.refundTimelineDays !== undefined) result.refund_timeline_days = order.refundTimelineDays;
  if (order.nextReminderDate !== undefined) result.next_reminder_date = order.nextReminderDate || null;
  if (order.reminderStatus !== undefined) result.reminder_status = order.reminderStatus;
  if (order.lastContactedDate !== undefined) result.last_contacted_date = order.lastContactedDate || null;
  if (order.reminderCount !== undefined) result.reminder_count = order.reminderCount;
  if (order.reminderHistory !== undefined) result.reminder_history = order.reminderHistory;
  return result;
}

// The archived_from_status / archived_at columns come from
// supabase/migrations/add_archive_reopen.sql. Until that migration is run, a
// write that includes them fails; retry once without them so archiving and
// reopening keep working (Reopen then works the status out from the dates).
const ARCHIVE_COLUMNS = ['archived_from_status', 'archived_at'] as const;
let archiveColumnsMissing = false;

// The first orders load while it is running, shared by everyone who asks for it.
let firstLoad: Promise<void> | null = null;

async function updateOrderRow(id: string, data: Record<string, unknown>) {
  const supabase = createClient();
  const row = { ...data };
  if (archiveColumnsMissing) for (const c of ARCHIVE_COLUMNS) delete row[c];
  let { error } = await supabase.from('orders').update(row).eq('id', id);
  if (error && ARCHIVE_COLUMNS.some((c) => c in row) && /archived_(from_status|at)/.test(error.message || '')) {
    archiveColumnsMissing = true;
    for (const c of ARCHIVE_COLUMNS) delete row[c];
    ({ error } = await supabase.from('orders').update(row).eq('id', id));
  }
  if (error) throw new Error(error.message);
}

export const useOrderStore = create<OrderStore>()((set, get) => ({
  orders: [],
  loading: true,
  initialized: false,
  loadError: null,

  fetchOrders: () => {
    // Several pages can ask for the first load at the same moment; they share one
    // request instead of downloading every order twice.
    if (firstLoad && !get().initialized) return firstLoad;
    const run = (async () => {
      const supabase = createClient();
      // Read the signed-in session locally (no extra network round trip). The orders
      // query is still limited to this user by the database's row-level security.
      const { data: { session } } = await supabase.auth.getSession();
      let user = session?.user ?? null;
      if (!user) user = (await supabase.auth.getUser()).data.user;
      if (!user) { set({ loading: false, initialized: true }); return; }

      let data: Record<string, unknown>[] | null = null;
      let error: { message: string } | null = null;
      try {
        ({ data, error } = await supabase
          .from('orders')
          .select('*')
          .order('order_date', { ascending: false }));
      } catch (err) {
        error = { message: err instanceof Error ? err.message : 'Network error' };
      }

      if (!error && data) {
        const orders = data.map(dbToOrder);
        // Compare local calendar dates (YYYY-MM-DD), not raw timestamps: `new
        // Date(dateStr)` parses a date-only string as UTC midnight, which is
        // still hours *before* midnight in IST — comparing that against
        // Date.now() flipped orders to the next status up to ~18 hours early,
        // while the return date they were shown was still technically open.
        const today = todayStr();

        // Automatic status moves. They are worked out here and shown at once; the
        // database is updated afterwards in the background, so opening a page never
        // waits for them. Each update only applies while the order still has the
        // status it was moved from, so it can never overwrite a change you made.
        // 1. Auto-deliver: orders still in 'ordered' status after 30 days from order date
        const delivered: Order[] = [];
        for (const o of orders) {
          if (o.status !== 'ordered' || !(today > addDays(o.orderDate, 30))) continue;
          o.status = 'delivered';
          o.deliveredDate = addDays(o.orderDate, 30);
          if (!o.returnPeriodDays) o.returnPeriodDays = 7;
          delivered.push(o);
        }

        // 2. Auto-refund-pending: delivered or reviewed orders after the full return closing day.
        const expired = new Set<string>();
        for (const o of orders) {
          if (o.status !== 'delivered' && o.status !== 'review_rating_submitted') continue;
          const window = getReturnWindow(o, today);
          if (window !== null && window.daysLeft <= 0) {
            o.status = 'refund_form_pending';
            expired.add(o.id);
          }
        }

        const writes: PromiseLike<unknown>[] = delivered.map((o) =>
          supabase
            .from('orders')
            .update({ status: o.status, delivered_date: o.deliveredDate, return_period_days: o.returnPeriodDays })
            .eq('id', o.id)
            .eq('status', 'ordered')
        );
        const deliveredIds = new Set(delivered.map((o) => o.id));
        const expiredOnly = [...expired].filter((id) => !deliveredIds.has(id));
        if (expiredOnly.length > 0) {
          writes.push(
            supabase
              .from('orders')
              .update({ status: 'refund_form_pending' })
              .in('id', expiredOnly)
              .in('status', ['delivered', 'review_rating_submitted'])
          );
        }
        if (writes.length > 0) {
          void Promise.all(writes).then(
            (results) => {
              for (const r of results as { error?: { message: string } | null }[]) {
                if (r?.error) console.warn('Automatic status update failed; it will be retried next time:', r.error.message);
              }
            },
            (err) => console.warn('Automatic status update failed; it will be retried next time:', err),
          );
        }

        set({ orders, loading: false, initialized: true, loadError: null });
      } else {
        // Keep any orders already on screen; pages show the error only when there is nothing to show.
        set({ loading: false, initialized: true, loadError: error?.message || 'Could not load your orders' });
      }
    })();
    if (!get().initialized) {
      firstLoad = run;
      void run.finally(() => {
        if (firstLoad === run) firstLoad = null;
      });
    }
    return run;
  },

  addOrder: async (orderData) => {
    const duplicate = get().orders.find((o) => o.orderId === orderData.orderId);
    if (duplicate) {
      throw new Error(`Order ID "${orderData.orderId}" already exists`);
    }

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const dbRow = orderToDb({
      ...orderData,
      status: 'ordered',
      isNewOrder: true,
      userId: user.id,
    } as Order & { userId: string });

    const { data, error } = await supabase
      .from('orders')
      .insert(dbRow)
      .select()
      .single();

    if (!error && data) {
      const newOrder = dbToOrder(data);
      set((state) => ({ orders: [newOrder, ...state.orders] }));
    }
  },

  editOrder: async (id, updates) => {
    const supabase = createClient();
    const dbRow = orderToDb(updates as Partial<Order>);

    const { error } = await supabase
      .from('orders')
      .update(dbRow)
      .eq('id', id);

    // Report failures. Callers show an error instead of a false "saved" message.
    if (error) throw new Error(error.message);

    set((state) => ({
      orders: state.orders.map((o) =>
        o.id === id ? { ...o, ...updates, updatedAt: new Date().toISOString() } : o
      ),
    }));
  },

  // ─── Follow-up / reminder ───

  // All active orders that have a live reminder, oldest due-date first.
  getFollowUps: () => {
    return get().orders
      .filter((o) =>
        o.status !== 'payment_received' &&
        o.status !== 'order_cancelled' &&
        !!o.nextReminderDate &&
        o.reminderStatus !== 'stopped'
      )
      .sort((a, b) => (a.nextReminderDate! < b.nextReminderDate! ? -1 : a.nextReminderDate! > b.nextReminderDate! ? 1 : 0));
  },

  // Count of follow-ups that are due today or overdue (drives the sidebar badge).
  getDueFollowUpCount: () => {
    const today = todayStr();
    return get().getFollowUps().filter((o) => o.nextReminderDate! <= today).length;
  },

  // Log a contact attempt and schedule the next reminder.
  markContacted: async (id, nextReminderDate, note) => {
    const order = get().orders.find((o) => o.id === id);
    if (!order) return;
    const today = todayStr();
    const nextDate = snapReminderDate(nextReminderDate);
    const entry: ReminderHistoryEntry = { date: today, action: 'contacted', nextReminderDate: nextDate };
    if (note && note.trim()) entry.note = note.trim();
    await get().editOrder(id, {
      lastContactedDate: today,
      reminderCount: (order.reminderCount || 0) + 1,
      nextReminderDate: nextDate,
      reminderStatus: 'scheduled',
      reminderHistory: [...(order.reminderHistory || []), entry],
    });
  },

  // Push the reminder to a later date without logging a contact.
  snoozeReminder: async (id, nextReminderDate, note) => {
    const order = get().orders.find((o) => o.id === id);
    if (!order) return;
    const nextDate = snapReminderDate(nextReminderDate);
    const entry: ReminderHistoryEntry = { date: todayStr(), action: 'snoozed', nextReminderDate: nextDate };
    if (note && note.trim()) entry.note = note.trim();
    await get().editOrder(id, {
      nextReminderDate: nextDate,
      reminderStatus: 'snoozed',
      reminderHistory: [...(order.reminderHistory || []), entry],
    });
  },

  // Payment received from the Follow-ups page. Same fields Update Order saves, so
  // Archive and Analytics see it the same way. The refund amount is not changed.
  markPaid: async (id, paymentReceivedDate, paymentBank) => {
    const order = get().orders.find((o) => o.id === id);
    if (!order) throw new Error('This order no longer exists. Refresh the page.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentReceivedDate)) throw new Error('Pick the date you received the payment.');
    const extras: Partial<Order> = {
      paymentReceivedDate,
      paymentBank: paymentBank.trim().slice(0, 60),
    };
    if (order.reminderStatus && order.reminderStatus !== 'stopped') {
      extras.reminderStatus = 'stopped';
      const entry: ReminderHistoryEntry = { date: todayStr(), action: 'stopped', note: PAID_STOP_NOTE };
      extras.reminderHistory = [...(order.reminderHistory || []), entry];
    }
    await get().updateOrderStatus(id, 'payment_received', extras);
  },

  // Undo for Follow-ups actions: put back exactly the fields those actions change.
  // Also used as Undo for Reopen in Archive, so it puts back the archive fields too.
  restoreFollowUp: async (snapshot) => {
    await updateOrderRow(snapshot.id, {
      status: snapshot.status,
      payment_received_date: snapshot.paymentReceivedDate || null,
      payment_bank: snapshot.paymentBank ?? null,
      next_reminder_date: snapshot.nextReminderDate || null,
      reminder_status: snapshot.reminderStatus ?? null,
      last_contacted_date: snapshot.lastContactedDate || null,
      reminder_count: snapshot.reminderCount ?? 0,
      reminder_history: snapshot.reminderHistory ?? [],
      archived_from_status: snapshot.archivedFromStatus ?? null,
      archived_at: snapshot.archivedAt ?? null,
    });
    set((state) => ({
      orders: state.orders.map((o) =>
        o.id === snapshot.id
          ? {
              ...o,
              status: snapshot.status,
              paymentReceivedDate: snapshot.paymentReceivedDate,
              paymentBank: snapshot.paymentBank,
              nextReminderDate: snapshot.nextReminderDate,
              reminderStatus: snapshot.reminderStatus,
              lastContactedDate: snapshot.lastContactedDate,
              reminderCount: snapshot.reminderCount,
              reminderHistory: snapshot.reminderHistory,
              archivedFromStatus: snapshot.archivedFromStatus ?? null,
              archivedAt: snapshot.archivedAt ?? null,
              updatedAt: new Date().toISOString(),
            }
          : o
      ),
    }));
  },

  reopenOrder: async (id) => {
    const order = get().orders.find((o) => o.id === id);
    if (!order) throw new Error('This order no longer exists. Refresh the page.');
    if (!isArchived(order)) throw new Error('This order is already open.');
    const status = previousStatusOf(order);
    const reminder = reopenedReminder(order);
    const data: Record<string, unknown> = {
      status,
      payment_received_date: null,
      payment_bank: null,
      archived_from_status: null,
      archived_at: null,
    };
    if (reminder.reminderStatus !== undefined) data.reminder_status = reminder.reminderStatus;
    if (reminder.reminderHistory !== undefined) data.reminder_history = reminder.reminderHistory;
    await updateOrderRow(id, data);
    set((state) => ({
      orders: state.orders.map((o) =>
        o.id === id
          ? {
              ...o,
              status,
              paymentReceivedDate: undefined,
              paymentBank: undefined,
              archivedFromStatus: null,
              archivedAt: null,
              ...reminder,
              updatedAt: new Date().toISOString(),
            }
          : o
      ),
    }));
    return order;
  },

  editPaymentDetails: async (id, paymentReceivedDate, paymentBank) => {
    const order = get().orders.find((o) => o.id === id);
    if (!order) throw new Error('This order no longer exists. Refresh the page.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentReceivedDate)) throw new Error('Pick the date you received the payment.');
    if (paymentReceivedDate > todayStr()) throw new Error('The paid date cannot be in the future.');
    await get().editOrder(id, { paymentReceivedDate, paymentBank: paymentBank.trim().slice(0, 60) });
  },

  linkOrdersToMediator: async (orderIds, mediatorId, mediatorPhone) => {
    const ids = orderIds.filter((id) => {
      const o = get().orders.find((x) => x.id === id);
      return !!o && !o.mediatorId;
    });
    if (ids.length === 0) return 0;
    const supabase = createClient();
    const patch: Record<string, unknown> = { mediator_id: mediatorId };
    if (mediatorPhone) patch.mediator_phone = mediatorPhone;
    // Only orders that are still unlinked, so a link made meanwhile is never replaced.
    const { error } = await supabase.from('orders').update(patch).in('id', ids).is('mediator_id', null);
    if (error) throw new Error(error.message);
    const set_ = new Set(ids);
    set((state) => ({
      orders: state.orders.map((o) =>
        set_.has(o.id) ? { ...o, mediatorId, ...(mediatorPhone ? { mediatorPhone } : {}), updatedAt: new Date().toISOString() } : o
      ),
    }));
    return ids.length;
  },

  // Stop all future reminders for this order (refund complete / no longer needed).
  stopReminders: async (id, note) => {
    const order = get().orders.find((o) => o.id === id);
    if (!order) return;
    const entry: ReminderHistoryEntry = { date: todayStr(), action: 'stopped' };
    if (note && note.trim()) entry.note = note.trim();
    await get().editOrder(id, {
      reminderStatus: 'stopped',
      reminderHistory: [...(order.reminderHistory || []), entry],
    });
  },

  updateOrderStatus: async (id, status, extras = {}) => {
    const updateData: Record<string, unknown> = { status };

    // Map extras to snake_case
    if (extras.deliveredDate !== undefined) updateData.delivered_date = extras.deliveredDate;
    if (extras.returnPeriodDays !== undefined) updateData.return_period_days = extras.returnPeriodDays;
    if (extras.reviewAfterDays !== undefined) updateData.review_after_days = extras.reviewAfterDays;
    if (extras.reviewRatingDate !== undefined) updateData.review_rating_date = extras.reviewRatingDate;
    if (extras.refundFormFilledDate !== undefined) updateData.refund_form_filled_date = extras.refundFormFilledDate;
    if (extras.informedMediatorDate !== undefined) updateData.informed_mediator_date = extras.informedMediatorDate;
    if (extras.paymentReceivedDate !== undefined) updateData.payment_received_date = extras.paymentReceivedDate;
    if (extras.paymentBank !== undefined) updateData.payment_bank = extras.paymentBank;
    if (extras.mediatorMessage !== undefined) updateData.mediator_message = extras.mediatorMessage;
    if (extras.refundFormLink !== undefined) updateData.refund_form_link = isSafeHttpUrl(extras.refundFormLink) ? extras.refundFormLink : null;
    if (extras.sellerLess !== undefined) updateData.seller_less = extras.sellerLess;
    if (extras.sellerLessPercent !== undefined) updateData.seller_less_percent = extras.sellerLessPercent;
    if (extras.commissionAmount !== undefined) updateData.commission_amount = extras.commissionAmount;
    if (extras.mediatorName !== undefined) updateData.mediator_name = extras.mediatorName;
    if (extras.mediatorId !== undefined) updateData.mediator_id = extras.mediatorId;
    if (extras.mediatorPhone !== undefined) updateData.mediator_phone = extras.mediatorPhone;
    if (extras.isReplacement !== undefined) updateData.is_replacement = extras.isReplacement;
    if (extras.replacementOrderId !== undefined) updateData.replacement_order_id = extras.replacementOrderId;
    if (extras.totalAmount !== undefined) updateData.total_amount = extras.totalAmount;
    // Reminder scheduling (set when transitioning into a reminder-eligible status)
    if (extras.refundTimelineDays !== undefined) updateData.refund_timeline_days = extras.refundTimelineDays;
    if (extras.nextReminderDate !== undefined) updateData.next_reminder_date = extras.nextReminderDate || null;
    if (extras.reminderStatus !== undefined) updateData.reminder_status = extras.reminderStatus;
    if (extras.reminderHistory !== undefined) updateData.reminder_history = extras.reminderHistory;

    // Remember where the order was when it is marked paid or cancelled, so
    // Reopen in Archive can put it back exactly there.
    const current = get().orders.find((o) => o.id === id);
    const archiveFields: Partial<Order> = {};
    if (current && isArchived({ status }) && !isArchived(current)) {
      archiveFields.archivedFromStatus = current.status;
      archiveFields.archivedAt = (status === 'payment_received' && extras.paymentReceivedDate) || todayStr();
    } else if (current && !isArchived({ status }) && isArchived(current)) {
      archiveFields.archivedFromStatus = null;
      archiveFields.archivedAt = null;
    }
    if (archiveFields.archivedFromStatus !== undefined) updateData.archived_from_status = archiveFields.archivedFromStatus;
    if (archiveFields.archivedAt !== undefined) updateData.archived_at = archiveFields.archivedAt;

    await updateOrderRow(id, updateData);

    set((state) => ({
      orders: state.orders.map((order) =>
        order.id === id
          ? { ...order, ...extras, ...archiveFields, status, updatedAt: new Date().toISOString() }
          : order
      ),
    }));
  },

  getOrder: (orderId) => get().orders.find((o) => o.orderId === orderId),

  getActiveOrders: (status = 'all', search = '', searchField = 'orderid', platform = 'all', month = 'all', today) => {
    // Active = everything except payment_received and order_cancelled
    let filtered = get().orders.filter((o) => o.status !== 'payment_received' && o.status !== 'order_cancelled');
    if (status === 'review_rating_pending') {
      const day = today || todayStr();
      filtered = filtered.filter((o) => isReviewRatingDue(o, day));
    } else if (status && status !== 'all') filtered = filtered.filter((o) => o.status === status);
    if (platform && platform !== 'all') filtered = filtered.filter((o) => o.platform === platform);
    if (month && month !== 'all') {
      filtered = filtered.filter((o) => {
        const d = new Date(o.orderDate);
        const m = (d.getMonth() + 1).toString().padStart(2, '0');
        const y = d.getFullYear().toString();
        return `${y}-${m}` === month;
      });
    }
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      filtered = filtered.filter((o) => {
        if (searchField === 'all') {
          return o.orderId.toLowerCase().includes(q) ||
            o.productName.toLowerCase().includes(q) ||
            o.reviewerName.toLowerCase().includes(q) ||
            o.mediatorName.toLowerCase().includes(q) ||
            o.brandName.toLowerCase().includes(q);
        }
        if (searchField === 'orderid') return o.orderId.toLowerCase().includes(q);
        if (searchField === 'product_name') return o.productName.toLowerCase().includes(q);
        if (searchField === 'reviewer_name') return o.reviewerName.toLowerCase().includes(q);
        return o.orderId.toLowerCase().includes(q);
      });
    }
    return filtered.sort((a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime());
  },

  getArchivedOrders: (search = '', platform = 'all') => {
    let filtered = get().orders.filter((o) => o.status === 'payment_received');
    if (platform && platform !== 'all') filtered = filtered.filter((o) => o.platform === platform);
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      filtered = filtered.filter((o) =>
        o.orderId.toLowerCase().includes(q) || o.productName.toLowerCase().includes(q)
      );
    }
    return filtered.sort((a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime());
  },

  getStats: (platform = 'all', today) => {
    let orders = get().orders;
    if (platform && platform !== 'all') orders = orders.filter((o) => o.platform === platform);
    const activeOrders = orders.filter((o) => o.status !== 'payment_received' && o.status !== 'order_cancelled');
    const totalAmount = activeOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const actualSpent = activeOrders.reduce((sum, o) => sum + (o.commissionAmount != null ? 0 : o.sellerLess), 0);
    const day = today || todayStr();
    return {
      totalOrders: activeOrders.length,
      totalAmount,
      actualSpent,
      refundFormPending: orders.filter((o) => o.status === 'refund_form_pending').length,
      refundFormFilled: orders.filter((o) => o.status === 'refund_form_filled').length,
      reviewRatingPending: orders.filter((o) => isReviewRatingDue(o, day)).length,
      archivedOrders: orders.filter((o) => o.status === 'payment_received').length,
    };
  },

  exportData: () => {
    const orders = get().orders;
    return JSON.stringify({ orders, exportedAt: new Date().toISOString(), version: '2.0' }, null, 2);
  },

  importData: async (jsonString: string) => {
    try {
      const data = JSON.parse(jsonString);
      if (!data.orders || !Array.isArray(data.orders)) return false;

      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return false;

      const dbRows = data.orders.map((o: Order) => ({
        ...orderToDb({ ...o, userId: user.id } as Order & { userId: string }),
        user_id: user.id,
      }));

      const { error } = await supabase.from('orders').insert(dbRows);
      if (error) return false;

      await get().fetchOrders();
      return true;
    } catch {
      return false;
    }
  },

  importFromTemplate: async (rows) => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { inserted: 0, skipped: [], error: 'Not signed in.' };

    const existingIds = new Set(get().orders.map((o) => o.orderId));
    const skipped: string[] = [];
    const toInsert: Array<Partial<Order>> = [];
    for (const r of rows) {
      if (existingIds.has(r.orderId)) {
        skipped.push(r.orderId);
      } else {
        toInsert.push(r);
      }
    }

    if (toInsert.length === 0) {
      return { inserted: 0, skipped };
    }

    const dbRows = toInsert.map((o) => ({
      ...orderToDb({ ...o, isNewOrder: true, userId: user.id } as Order & { userId: string }),
      user_id: user.id,
    }));

    const { error } = await supabase.from('orders').insert(dbRows);
    if (error) return { inserted: 0, skipped, error: error.message };

    await get().fetchOrders();
    return { inserted: toInsert.length, skipped };
  },
}));

