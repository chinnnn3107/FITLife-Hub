// The state of the checkout screen: the cart, the draft total and the invoice request being sent.
// The client never calculates prices; the draft comes from POST /invoices/preview.
//
// When the network fails while the invoice is being sent, the result is unknown. The same request
// (same body, same Idempotency-Key) must then be sent again, so the server never creates two invoices.
//
// makeKey: a function that returns a new Idempotency-Key (tests give a fixed one).
export function createCheckoutState(makeKey) {
  if (!makeKey) {
    makeKey = function () {
      return crypto.randomUUID();
    };
  }

  const state = {
    lines: [], // the cart
    draft: null, // the last preview from the server
    pending: null, // { key, body } of an invoice request whose result is not known yet
  };

  // The cart changed, so the draft is no longer right. Not allowed while a request is pending.
  state.invalidate = function () {
    if (state.pending) {
      throw new Error('CHECKOUT_PENDING');
    }
    state.draft = null;
  };

  state.add = function (line) {
    state.invalidate();
    state.lines.push({ ...line });
  };

  state.remove = function (index) {
    state.invalidate();
    state.lines.splice(index, 1);
  };

  state.setDraft = function (draft) {
    state.draft = draft;
  };

  // Makes the invoice request. While a request is pending, the same request is returned again.
  state.request = function (customer, paymentMethod, discountAmount) {
    if (state.pending) {
      return state.pending;
    }
    if (!state.draft) {
      throw new Error('PREVIEW_REQUIRED');
    }
    const body = {
      ...customer,
      paymentMethod: paymentMethod,
      discountAmount: discountAmount,
      expectedTotalAmount: state.draft.totalAmount,
      lines: state.lines,
    };
    // structuredClone: later changes of the cart can never change the request that was sent.
    state.pending = { key: makeKey(), body: structuredClone(body) };
    return state.pending;
  };

  // The request failed. uncertain = true: network error, keep the request to send it again.
  state.failed = function (uncertain) {
    if (!uncertain) {
      state.pending = null;
      state.draft = null;
    }
  };

  // The invoice was created: start a new empty cart.
  state.completed = function () {
    state.pending = null;
    state.draft = null;
    state.lines = [];
  };

  return state;
}
