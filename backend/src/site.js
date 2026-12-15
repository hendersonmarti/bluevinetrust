import { one } from './db.js';

/** Defaults for everything staff can edit under Settings and Website. Saved values override these. */
export const DEFAULTS = {
  settings: {
    // Off until the business is cleared to take customer money. Turned on in Admin > Settings.
    accepting_funds: false,
    kyc_for_investment: false,
    kyc_for_withdrawal: true,
    min_withdrawal_cents: 5000,
    aml_large_cents: 1000000,
    aml_daily_count: 5,
    legal_entity: '',
    registration_number: '',
    support_email: '',
    support_phone: '',
    office_address: '',
  },
  content: {
    hero_title: 'Crypto investing with the numbers in plain sight',
    hero_subtitle: 'Choose a plan, see its terms and risks before you commit, and follow every deposit, return and withdrawal in one account record.',
    about: `## What we do
Bluevine Trust offers cryptocurrency investment plans with a stated term, a stated return structure and a stated level of risk. You choose a plan, fund it, and follow it from your dashboard until it matures.

## How we handle your money records
Every movement on your account is written to a permanent ledger. Entries cannot be edited or deleted, by you or by our staff. If something needs correcting, the correction appears as its own entry.

## How returns work
Plan returns are targets unless the plan terms say otherwise. Each plan says how often returns are added: daily, weekly, monthly or once at the end. They appear on your investment with the basis for each figure, including losses when they happen, and become available when the plan ends.

## Who checks what
Deposits are verified before they are credited, and crypto payments are checked against the blockchain. Identity checks protect your account and help us meet anti-money-laundering requirements.`,
    faqs: [
      { q: 'Are returns guaranteed?', a: 'No. Crypto assets are volatile and you can lose some or all of the money you invest. Figures shown on a plan are targets unless its terms say otherwise.' },
      { q: 'When does my investment start?', a: 'After your payment has been verified. The start and maturity dates then appear on the investment in your dashboard.' },
      { q: 'How do I pay?', a: 'Pick one of the payment methods shown when you make a deposit. You will get the exact details and a unique reference. After paying, submit your transaction hash or receipt.' },
      { q: 'Why do I need to verify my identity?', a: 'Identity checks help prevent fraud and money laundering. You will need a government-issued document and a photo of yourself.' },
      { q: 'How do withdrawals work?', a: 'Request any amount up to your available balance. The amount is set aside straight away, our team reviews the request, and you are notified when it is paid. If a request is declined you see the reason and the money returns to your available balance.' },
      { q: 'Can I withdraw before my plan matures?', a: 'No. The money you invested and the returns added to it stay in the plan until it ends. Your available balance can be withdrawn at any time.' },
      { q: 'What happens when my plan ends?', a: 'Once the final result is confirmed, you choose: withdraw the money, end the investment and keep the money in your available balance, or renew into the same plan.' },
    ],
    terms: `## About these terms
These terms apply when you open an account or invest through Bluevine Trust. Read them together with the Risk Disclosure, the Privacy Policy and the terms of each plan.

## Your account
You must be at least 18, give accurate information and keep your login details private. We may ask for identity documents before you deposit, invest or withdraw.

## Deposits
A deposit is credited only after we have verified the payment. If the amount received differs from the amount requested, we credit the amount received.

## Investments
When you confirm an investment you accept the plan terms shown at that time. A copy is kept with your investment and later changes to the plan do not affect it.

## Returns
Unless the plan terms state otherwise, return figures are targets and not promises. Losses reduce the principal returned to you.

## Suspension
We may suspend an account where we suspect fraud, where the law requires it, or where identity checks cannot be completed.

## Contact
Use the Contact page or open a support request from your dashboard.`,
    privacy: `## What we collect
We collect the details you give us when you register, identity documents you submit for verification, payment receipts, and records of your activity on the platform.

## Why we use it
We use this information to run your account, verify payments and identity, prevent fraud and meet our legal obligations.

## Who can see it
Access is limited to staff whose role requires it. Service providers that host our systems process data on our behalf. We share information with authorities where the law requires it.

## How long we keep it
Financial and identity records are kept for as long as the law requires, even after an account is closed.

## Your choices
You can update your profile at any time. Contact us to ask for a copy of your data or to raise a concern.`,
    withdrawal_policy: `## What you can withdraw
You can withdraw any amount between the minimum shown on the withdrawal page and your available balance. Money in an active plan, including returns added to it, becomes available when the plan has ended and you choose to withdraw or end it.

## Review
Our team reviews each request. We may ask for more information where a payment looks unusual.

## Decisions
When a request is approved and paid, you receive the payment reference. When a request is declined, you see the reason and the full amount returns to your available balance.

## Fees
We never ask you to pay a fee, tax or further deposit to release a withdrawal. Report anyone who does.`,
    risk: `## You can lose money
Crypto assets are highly volatile. You may lose some or all of the money you invest. Only invest what you can afford to lose.

## Targets are not promises
Target returns describe what a plan aims for. Actual results can be lower, zero or negative.

## Access to your money
Money in an active plan, including returns added to it, is committed until the plan ends and its final result is confirmed, which may be after the maturity date.

## Payments are hard to reverse
Crypto transfers cannot be reversed. Check the network and address carefully before you send.

## Protection
Crypto investments may not be covered by deposit insurance or investor compensation schemes. If you are unsure, speak to an independent financial adviser.`,
  },
};

export async function getSite(c, key) {
  const row = await one(c, 'SELECT value FROM site_config WHERE key = $1', [key]);
  return { ...DEFAULTS[key], ...row?.value };
}
export const saveSite = (c, key, value) =>
  c.query('INSERT INTO site_config (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()', [key, JSON.stringify(value)]);
