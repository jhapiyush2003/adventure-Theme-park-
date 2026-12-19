/**
 * DEMO PAYMENT SIMULATION
 * -----------------------
 * Nothing in this file talks to a bank, card network, UPI service or any
 * payment gateway. It maps a visitor's chosen demo outcome to a database state.
 * Card numbers, CVVs and UPI IDs never reach the server (see the strict schema
 * in routes/bookings.js) and no transaction IDs are fabricated.
 */

export const PAYMENT_MODES = ['UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'PAY_AT_PARK'];
export const SIMULATED_MODES = ['UPI', 'CREDIT_CARD', 'DEBIT_CARD'];

export const DEMO_BANNER = 'DEMO MODE — NO REAL MONEY WILL BE CHARGED.';
export const DEMO_RECEIPT_LABEL = 'DEMO RECEIPT — NOT A VALID PAYMENT RECEIPT.';

/** Returns the booking/payment state resulting from a payment attempt. */
export function resolvePayment(mode, demoOutcome) {
  if (mode === 'PAY_AT_PARK') {
    return { payment_status: 'PAY_AT_PARK', booking_status: 'CONFIRMED' };
  }
  if (demoOutcome === 'SUCCESS') {
    return { payment_status: 'SIMULATED_SUCCESS', booking_status: 'CONFIRMED' };
  }
  // A failed simulation leaves the booking unconfirmed so the visitor can retry.
  return { payment_status: 'SIMULATED_FAILED', booking_status: 'PENDING' };
}

const MODE_LABEL = { UPI: 'UPI', CREDIT_CARD: 'Credit Card', DEBIT_CARD: 'Debit Card', PAY_AT_PARK: 'Pay at Park' };
export const modeLabel = (m) => MODE_LABEL[m] || null;

/** Human-readable, honest description of a booking's payment state. */
export function describePayment(b) {
  const base = { is_real_payment: false, demo: false, headline: '', detail: '', receipt: null };
  switch (b.payment_status) {
    case 'PAY_AT_PARK':
      return {
        ...base,
        headline: 'Payment due at the park',
        detail: `Your booking is reserved. Please pay INR ${b.total_inr} at the park entrance on your visit date. No online payment was taken.`,
      };
    case 'SIMULATED_SUCCESS':
      return {
        ...base,
        demo: true,
        headline: 'Booking confirmed — demo payment only',
        detail: `${DEMO_BANNER} This was a simulated ${modeLabel(b.payment_mode)} payment. No money moved and no payment was collected.`,
        receipt: {
          label: DEMO_RECEIPT_LABEL,
          booking_reference: b.reference,
          amount_inr: b.total_inr,
          mode: b.payment_mode,
          outcome: 'SIMULATED_SUCCESS',
        },
      };
    case 'SIMULATED_FAILED':
      return {
        ...base,
        demo: true,
        headline: 'Demo payment failed — booking not confirmed',
        detail: `${DEMO_BANNER} The simulated ${modeLabel(b.payment_mode)} payment failed. You can try again or choose another payment mode.`,
        receipt: {
          label: DEMO_RECEIPT_LABEL,
          booking_reference: b.reference,
          amount_inr: b.total_inr,
          mode: b.payment_mode,
          outcome: 'SIMULATED_FAILED',
        },
      };
    default:
      return { ...base, headline: 'Awaiting payment choice', detail: 'Choose a payment mode to confirm this booking.' };
  }
}
