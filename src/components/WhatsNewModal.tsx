'use client';

import { useEffect } from 'react';
import { WHATS_NEW_STORAGE_KEY, LATEST_VERSION } from './whatsNewConstants';

export { WHATS_NEW_STORAGE_KEY, LATEST_VERSION };

interface WhatsNewModalProps {
  open: boolean;
  onClose: () => void;
}

const CHANGELOG = [
  {
    version: 'v1.1.24',
    date: 'Dec 2026',
    items: [
      { type: 'new', text: 'A mediator can now have other names. If Vaishnavi sometimes asks you to write "Vaishu", save Vaishu under Vaishnavi: both share her WhatsApp number, and each order keeps the name the mediator asked for.' },
      { type: 'new', text: 'In the order form, typing a mediator\'s name shows their main name with their other names listed under it. Pick the one for this order and the number fills in.' },
      { type: 'new', text: 'If you type a new name with a number that\'s already saved, the form asks if it\'s the same person. Tap Yes and the name is added under that mediator in Account Settings.' },
      { type: 'new', text: 'Account Settings → Mediators shows each mediator\'s other names. Add or remove names there, and search finds a mediator by any of their names.' },
      { type: 'improvement', text: 'When you add another name in Settings, it suggests names you already have, so you don\'t mistype. If the name is saved as its own mediator without a number, like a separate "Mood Off", you can move it under the right mediator and the separate entry is removed.' },
      { type: 'improvement', text: 'Follow-ups and the Archive mediator filter treat all of a mediator\'s names as one person, so you get one group and one WhatsApp message for all their orders.' },
      { type: 'improvement', text: 'Renaming a mediator can keep the old name as another name, so older orders still find them.' },
    ],
  },
  {
    version: 'v1.1.23',
    date: 'Nov 2026',
    items: [
      { type: 'fix', text: 'Changing the seller\'s less or commission in Edit Details and then pressing Update Order no longer puts the old amount back.' },
      { type: 'fix', text: 'Update Order and Edit Details show "Saving…" and can\'t be saved twice by a double tap.' },
      { type: 'fix', text: 'Tapping outside Update Order or Edit Details no longer throws away what you typed. You\'re asked before anything is discarded.' },
      { type: 'fix', text: 'On phones, the New Order button no longer covers the buttons of the last order on the Dashboard.' },
      { type: 'fix', text: 'Edit Details stops you from giving an order an ID you already use for another order.' },
      { type: 'improvement', text: 'Order cards show the full order ID, product, reviewer and mediator name instead of cutting them off.' },
      { type: 'improvement', text: 'The mediator message is easier to rely on: text-only messages get a Message button, the message stays visible after you save a refund form link, links ending in a full stop or bracket open correctly, and a product link is never called the refund form. Copy the message with one tap.' },
      { type: 'improvement', text: 'The Dashboard opens much faster on slow internet. Your orders show first, and automatic status changes are saved in the background.' },
      { type: 'improvement', text: 'The Dashboard shows 30 orders at a time and loads more as you scroll. Platform tabs list only the platforms you have active orders on.' },
      { type: 'fix', text: 'If your orders fail to load, the Dashboard shows a Try again button instead of "No orders found".' },
      { type: 'fix', text: 'Copy for WhatsApp tells you when your phone blocked the copy, instead of saying it worked.' },
      { type: 'fix', text: 'The CSV export keeps product names with quotes or commas in one cell, and Excel shows ₹ and Hindi text correctly.' },
    ],
  },
  {
    version: 'v1.1.22',
    date: 'Nov 2026',
    items: [
      { type: 'new', text: 'Archive has a new Monthly tab: see how much refund you received each month of the year, then open a month to see which bank it landed in and every order paid that month.' },
      { type: 'new', text: 'Reopen an order from Archive if you marked it paid or cancelled by mistake. It goes back to the exact status it had before, shows on the Dashboard again, and its follow-up reminder comes back. You can undo it right after.' },
      { type: 'new', text: 'Tap any archived order to see its full journey from ordered to paid, copy its order ID, or fix a wrong paid date or bank.' },
      { type: 'improvement', text: 'One search box in Archive finds orders by order ID, product, brand, mediator, reviewer or bank as you type.' },
      { type: 'improvement', text: 'New Archive filters: date paid or cancelled, platform, mediator, reviewer (type a few letters and pick from your own names) and bank, plus sorting by newest, oldest, highest refund or longest wait.' },
      { type: 'fix', text: 'Refund received in Archive now counts only paid orders. Cancelled orders show ₹0 instead of a received amount.' },
      { type: 'improvement', text: 'Archive shows 30 orders at a time and loads more as you scroll, so it stays quick with hundreds of orders. Full order IDs are never cut off.' },
      { type: 'fix', text: 'If your orders fail to load, Archive shows a Try again button instead of an empty list.' },
    ],
  },
  {
    version: 'v1.1.21',
    date: 'Nov 2026',
    items: [
      { type: 'new', text: 'Follow-ups now shows money first: how much is due now, how much is waiting in total, and your longest wait.' },
      { type: 'new', text: 'By mediator groups your follow-ups per mediator. Tick the orders you want, and send them all in one WhatsApp message. Only the ticked orders are marked as contacted.' },
      { type: 'new', text: 'Got paid on a follow-up asks only for the date you received the payment and, if you like, the bank. The order moves to Archive with its refund amount unchanged.' },
      { type: 'new', text: 'Mediator cards show how fast that mediator usually pays, once you have 3 paid orders with them.' },
      { type: 'improvement', text: 'WhatsApp and Contacted sit right on each follow-up, with the full order ID visible. Contacted sets the next reminder 3 working days later, and every action can be undone for a few seconds.' },
      { type: 'improvement', text: 'Follow-up messages get firmer when you have already asked about an order before. You can still pick the tone or edit the text before sending.' },
      { type: 'fix', text: 'The Follow-ups page no longer slides sideways on phones, and the mediator filter only lists mediators who have follow-ups in the current view, with the same name never listed twice.' },
      { type: 'fix', text: 'If saving a follow-up or an order edit fails, you now see an error instead of a success message.' },
      { type: 'improvement', text: 'Feature Requests and Follow-ups open faster. Coming back to Feature Requests now shows your list straight away and refreshes it in the background.' },
      { type: 'improvement', text: 'While pages load, you now see the OrderFlow logo when the app opens, then the outline of the page (cards, totals, lists) until your data arrives, instead of a blank spinner. Small things that open inside a page show three dots for a moment.' },
      { type: 'fix', text: 'Archive and Analytics no longer flash "no orders" or zero totals while your orders are still loading.' },
      { type: 'fix', text: 'The Dashboard and Archive no longer slide sideways on small phones.' },
    ],
  },
  {
    version: 'v1.1.20',
    date: 'Nov 2026',
    items: [
      { type: 'new', text: 'Feature Requests checks as you type. If OrderFlow already does what you want, you get a link straight to it, and if someone already asked for it, you can add your Me too instead of posting a copy.' },
      { type: 'new', text: 'Every request now shows where it stands: Under review, Planned, In progress, Shipped, Already exists, or Not planned with the reason. Browse them by tab, area, or search.' },
      { type: 'new', text: 'The Mine tab collects the requests you posted or said Me too to, with a red dot when the developer replies or changes a status.' },
      { type: 'new', text: 'Talk to the developer, at the bottom right of Feature Requests, lets you chat on WhatsApp or Telegram, or leave a private message and get the reply right on the page.' },
      { type: 'improvement', text: 'Like and Dislike are replaced by a single Me too, and new accounts can vote straight away instead of waiting 15 days. Your existing likes are kept.' },
    ],
  },
  {
    version: 'v1.1.19',
    date: 'Nov 2026',
    items: [
      { type: 'improvement', text: 'On Follow-ups there is one WhatsApp action. It copies the message, unless that mediator is saved with a number, in which case Send to mediator opens their chat with the same message, emojis included.' },
    ],
  },
  {
    version: 'v1.1.18',
    date: 'Nov 2026',
    items: [
      { type: 'new', text: 'On Follow-ups, Follow up with mediator opens WhatsApp to that person when you saved their number, with the follow-up message already written. If there is no saved number, Send on WhatsApp still opens WhatsApp so you can choose who to message.' },
    ],
  },
  {
    version: 'v1.1.17',
    date: 'Nov 2026',
    items: [
      { type: 'fix', text: 'Mediator and reviewer suggestions stay closed until you type at least one letter. On a phone, you can scroll the list without it selecting a name by accident.' },
    ],
  },
  {
    version: 'v1.1.16',
    date: 'Nov 2026',
    items: [
      { type: 'improvement', text: 'On a new or edited order, type a mediator or reviewer name and matching names appear underneath, including people you saved and names already on your orders. Choose from my mediators or Choose from my reviewers to browse the saved list if you do not remember the name. Tap a name, or use the arrow keys and Enter, to fill it in. A saved mediator\'s WhatsApp number fills in too.' },
    ],
  },
  {
    version: 'v1.1.15',
    date: 'Nov 2026',
    items: [
      { type: 'security', text: 'On Feature Requests, other signed-in users can no longer read the full email on a request. The card still shows the shortened address, such as jo***@gmail.com.' },
      { type: 'security', text: 'The Telegram order bot on the live site now stays closed unless its webhook secret is set, so a missing secret cannot leave order lookup open.' },
    ],
  },
  {
    version: 'v1.1.14',
    date: 'Nov 2026',
    items: [
      { type: 'new', text: 'Save the reviewer accounts you use in Settings. On a new or edited order, pick a saved name or type a new one and tick Save to reviewer list. Deleting a name later leaves orders that already used it unchanged.' },
      { type: 'improvement', text: 'On Follow-ups, copy an order ID from the list without opening the order.' },
    ],
  },
  {
    version: 'v1.1.13',
    date: 'Oct 2026',
    items: [
      { type: 'new', text: 'Save your mediators, with an optional WhatsApp number, in Settings. Pick them when you add or edit an order, and tap the WhatsApp icon to open a chat.' },
    ],
  },
  {
    version: 'v1.1.12',
    date: 'Oct 2026',
    items: [
      { type: 'improvement', text: 'Review reminders now come after the full number of days you pick. Delivered on the 26th with “After 3 days” reminds you on the 30th — the 27th, 28th and 29th all pass first.' },
    ],
  },
  {
    version: 'v1.1.11',
    date: 'Oct 2026',
    items: [
      { type: 'improvement', text: 'The homepage now loads its full description right away, including a short FAQ, so you can see what OrderFlow does before you sign in.' },
      { type: 'new', text: 'The Contact page is public. You can reach email, Telegram, Discord, and WhatsApp support without signing in.' },
    ],
  },
  {
    version: 'v1.1.10',
    date: 'Oct 2026',
    items: [
      { type: 'improvement', text: 'Refund timelines now use working days, Monday to Friday. The usual 60-day follow-up is 60 working days, and Update Order shows the expected date. Overdue counts and snooze options use the same working days, so a follow-up does not land on a weekend. Return windows and review timing are unchanged.' },
    ],
  },
  {
    version: 'v1.1.9',
    date: 'Oct 2026',
    items: [
      { type: 'improvement', text: 'Follow-ups now measure how long a refund has been waiting in working days, Monday to Friday. Weekends are skipped, and the day you filled the refund form does not count. The WhatsApp follow-up uses the same working-day count.' },
    ],
  },
  {
    version: 'v1.1.8',
    date: 'Oct 2026',
    items: [
      { type: 'new', text: 'Commission deals: on the order form, choose “Commission deal instead?” when the mediator pays the product amount back plus a small flat commission, such as ₹50 or ₹100. The refund is the order amount plus that commission. Seller’s Less stays the default, and an order is one or the other.' },
      { type: 'improvement', text: 'You can switch an existing order to a commission deal, or back to Seller’s Less, from Edit Order. Order cards, archive, follow-ups, and WhatsApp copy show the commission and the updated refund.' },
    ],
  },
  {
    version: 'v1.1.7',
    date: 'Oct 2026',
    items: [
      { type: 'new', text: 'When you mark an order Delivered, choose when to submit the rating or review: after 1 day, after 3 days, after 7 days, or after the return period (the usual timing). Early reviews show on a new Rating & Review Pending card so you can mark them submitted without waiting out the return window.' },
      { type: 'improvement', text: 'The refund form still waits until the return window ends. Submitting a review early does not change when the order moves to Refund Form Pending.' },
      { type: 'improvement', text: 'Rating & Review Pending replaces the Actual Spent card on the dashboard for every account. Seller Less is still shown on each order.' },
    ],
  },
  {
    version: 'v1.1.6',
    date: 'Oct 2026',
    items: [
      { type: 'improvement', text: 'Orders marked Review/Rating Submitted now also move to Refund Form Pending after their return window closes, while keeping the submitted review date.' },
    ],
  },
  {
    version: 'v1.1.5',
    date: 'Oct 2026',
    items: [
      { type: 'improvement', text: 'Return windows show “Ends today” on their closing date and stay open through the entire day. The dashboard now refreshes after midnight or when you return to an open tab, so expired Delivered orders can move to Refund Form Pending.' },
    ],
  },
  {
    version: 'v1.1.4',
    date: 'Oct 2026',
    items: [
      { type: 'fix', text: 'Your return closing date stays visible on order cards and in order details after submitting a review or changing status. Return tracking is hidden for Refund Form Filled orders.' },
    ],
  },
  {
    version: 'v1.1.3',
    date: 'Sep 2026',
    items: [
      { type: 'new', text: 'Update Order now offers a 1-day return period, for products like cosmetics that come with a shorter return window.' },
    ],
  },
  {
    version: 'v1.1.2',
    date: 'Sep 2026',
    items: [
      { type: 'fix', text: 'Update Order now shows a clear error if saving fails, instead of a misleading "Order updated" message when nothing was actually saved.' },
    ],
  },
  {
    version: 'v1.1.1',
    date: 'Sep 2026',
    items: [
      { type: 'security', text: 'The Telegram order-lookup bot now also asks for the email used on the order, not just the Order ID, before showing any details — closing a gap where an Order ID alone could reveal another account’s order.' },
      { type: 'security', text: 'Refund Form Link now only accepts real http:// or https:// links, both when you save an order and wherever the link is shown.' },
      { type: 'security', text: 'Marking a feature request as done or posting a dev-team comment on it is now also enforced on our servers, not just hidden in the UI for non-admins.' },
    ],
  },
  {
    version: 'v1.1.0',
    date: 'Sep 2026',
    items: [
      { type: 'fix', text: "Fixed a timezone bug where an order could jump to “Refund Form Pending” up to a day early — while the return date shown on the card was still open. The return window now stays open through its full last day." },
    ],
  },
  {
    version: 'v1.0.9',
    date: 'Sep 2026',
    items: [
      { type: 'new', text: "Seller's Less can now be entered as a flat ₹ amount, a Refund %, or a Less % — pick whichever matches the mediator's message and OrderFlow works out the ₹ amount for you." },
      { type: 'improvement', text: 'Anywhere the deducted amount is shown (order cards, follow-ups, archive, Update Order, WhatsApp copy), it now shows the % alongside the ₹ amount, e.g. "50% (₹649)", instead of just the ₹ figure.' },
    ],
  },
  {
    version: 'v1.0.8',
    date: 'Sep 2026',
    items: [
      { type: 'new', text: 'New order type: Order Deal — added based on a request from the Feature Requests board. Available when creating an order, editing an order, and in the Excel import template.' },
      { type: 'improvement', text: 'Order Type is now a single-tap segmented control on the order form instead of radio buttons, and Exchange Deal uses a toggle switch — quicker to fill on mobile.' },
    ],
  },
  {
    version: 'v1.0.7',
    date: 'May 2026',
    items: [
      { type: 'new', text: 'Public landing page — a full feature overview of OrderFlow at a glance, with platform badges, workflow steps, and a direct link to try the demo. Share it with anyone curious about what OrderFlow does.' },
      { type: 'new', text: 'Live demo dashboard — explore the complete OrderFlow interface with real sample orders, no sign-up required. See KPI cards, filters, order cards, and status badges exactly as they appear in your real account.' },
      { type: 'new', text: '16-step guided walkthrough — an interactive spotlight tour takes you through every feature: KPI cards, search & filters, adding orders, importing history, updating status, the mediator message panel, archive, analytics, and more. Auto-starts on your first demo visit.' },
      { type: 'new', text: 'Demo order modal — during the walkthrough, step into a read-only order and see how the mediator message, refund form link, WhatsApp copy, Telegram tracking, and status update flow all work together in one place.' },
      { type: 'improvement', text: 'Tour auto-opens the mobile sidebar when reaching Archive, Analytics, and Feature Requests steps — no dead popups on small screens.' },
      { type: 'improvement', text: 'Restart tour anytime from the demo banner — the walkthrough remembers where you left off via localStorage and can be replayed without refreshing.' },
    ],
  },
  {
    version: 'v1.0.6',
    date: 'Apr 2026',
    items: [
      { type: 'new', text: 'Excel import template — download from profile menu, fill old orders offline, then import in one go' },
      { type: 'new', text: 'Template mirrors the order form: platform, email, product, date, amount, deal type, plus a single Status Date that adapts to the status you pick (Delivered / Review / Refund Form Filled / Informed Mediator / Payment Received)' },
      { type: 'improvement', text: 'Date cells use the real Excel date type — double-click for a calendar in Excel Online / Google Sheets, or type DD/MM/YYYY in Excel desktop' },
      { type: 'improvement', text: 'Mediator and Reviewer are free-text columns so you can use your own names' },
      { type: 'improvement', text: 'Import auto-detects Excel template (.xlsx) vs JSON backup; row-level validation tells you the exact row to fix' },
      { type: 'improvement', text: 'Duplicate Order IDs are skipped — existing orders are never overwritten' },
      { type: 'improvement', text: 'Faster dashboard load — heavy modals (Filters, What\u2019s New, Update/Edit Order) now load on-demand' },
      { type: 'fix', text: 'Mobile sidebar shows the open-in-new-tab icon next to Order Form, matching desktop' },
    ],
  },
  {
    version: 'v1.0.5',
    date: 'Apr 2026',
    items: [
      { type: 'new', text: 'Feature Requests board — submit, like, and dislike ideas' },
      { type: 'new', text: "What's New section with changelog" },
      { type: 'new', text: 'Platform checkbox selection in order form (no more settings redirect)' },
      { type: 'new', text: 'Admin controls on Feature Requests (mark done, dev team comments)' },
    ],
  },
  {
    version: 'v1.0.4',
    date: 'Mar 2026',
    items: [
      { type: 'new', text: 'Telegram bot for order tracking by Order ID (no login needed)' },
      { type: 'security', text: 'Rate limiting on all auth routes (max 5 attempts / 15 min)' },
      { type: 'security', text: 'Disposable email domains blocked at signup' },
    ],
  },
  {
    version: 'v1.0.3',
    date: 'Feb 2026',
    items: [
      { type: 'new', text: 'Meesho, Ajio, Blinkit, Shopsy, Nykaa added as default platforms' },
      { type: 'fix', text: 'Fixed duplicate order bug — cancelling one no longer affects others with same Order ID' },
      { type: 'fix', text: 'Fixed date picker showing wrong "today" date in IST timezone' },
    ],
  },
  {
    version: 'v1.0.2',
    date: 'Jan 2026',
    items: [
      { type: 'new', text: 'Archive page for completed/paid orders' },
      { type: 'new', text: 'Analytics page with order insights and charts' },
      { type: 'new', text: 'Excel/CSV and JSON export' },
    ],
  },
  {
    version: 'v1.0.1',
    date: 'Dec 2025',
    items: [
      { type: 'new', text: 'Copy order details for WhatsApp sharing' },
      { type: 'new', text: 'Import/export JSON backup' },
      { type: 'improvement', text: 'Collapsible sidebar with icon-only mode on desktop' },
    ],
  },
];

const TYPE_STYLES: Record<string, { label: string; cls: string }> = {
  new: { label: 'New', cls: 'bg-blue-500/20 text-blue-400 border border-blue-500/30' },
  fix: { label: 'Fix', cls: 'bg-green-500/20 text-green-400 border border-green-500/30' },
  improvement: { label: 'Improved', cls: 'bg-purple-500/20 text-purple-400 border border-purple-500/30' },
  security: { label: 'Security', cls: 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30' },
};

export default function WhatsNewModal({ open, onClose }: WhatsNewModalProps) {
  useEffect(() => {
    if (open) {
      localStorage.setItem(WHATS_NEW_STORAGE_KEY, LATEST_VERSION);
    }
  }, [open]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (open) document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative w-full max-w-lg bg-dashboard-card border border-dashboard-border rounded-2xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-dashboard-border">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-accent-blue/20 flex items-center justify-center">
              <svg className="w-5 h-5 text-accent-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
            </div>
            <div>
              <h2 className="text-base font-semibold text-text-primary">What&apos;s New</h2>
              <p className="text-xs text-text-muted">Latest updates in OrderFlow</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-dashboard-bg text-text-muted hover:text-text-primary transition"
            aria-label="Close"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto flex-1 px-6 py-4 space-y-6">
          {CHANGELOG.map((release, i) => (
            <div key={release.version}>
              <div className="flex items-center gap-3 mb-3">
                <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${i === 0 ? 'bg-accent-blue text-white' : 'bg-dashboard-bg text-text-secondary border border-dashboard-border'}`}>
                  {release.version}
                </span>
                <span className="text-xs text-text-muted">{release.date}</span>
                {i === 0 && (
                  <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide text-green-400 bg-green-500/10 border border-green-500/20 px-2 py-0.5 rounded-full">
                    Latest
                  </span>
                )}
              </div>
              <ul className="space-y-2">
                {release.items.map((item, j) => {
                  const style = TYPE_STYLES[item.type] ?? TYPE_STYLES.improvement;
                  return (
                    <li key={j} className="flex items-start gap-3">
                      <span className={`mt-0.5 flex-shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded ${style.cls}`}>
                        {style.label}
                      </span>
                      <span className="text-sm text-text-secondary leading-snug">{item.text}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-dashboard-border bg-dashboard-bg/50">
          <p className="text-xs text-text-muted text-center">OrderFlow — built for e-commerce order management</p>
        </div>
      </div>
    </div>
  );
}

