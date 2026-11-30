// The page Stripe Checkout returns to after a printed book's payment in the DayCasion app (checkout/?r=paid) or when the
// member goes back without paying (checkout/?r=cancelled). This page has no sign-in and reads nothing: Stripe's
// return only means the payment page was finished, not that the payment is confirmed (Stripe confirms it to DayCasion
// separately, usually within seconds), so it never says "payment received". The app shows the order once confirmed.
(function () {
  const r = new URLSearchParams(location.search).get('r');
  const set = (id, text) => { const e = document.getElementById(id); if (e) e.textContent = text; };
  if (r === 'paid') {
    document.title = 'Confirming your payment · DayCasion';
    set('ret-h', 'Confirming your payment…');
    set('ret-p', 'We’re confirming your payment with Stripe. You’ll see it in the DayCasion app shortly, in My Keepsakes.');
    set('ret-next', 'If it doesn’t appear in a few minutes, contact info@daycasion.com. You won’t be charged twice.');
  } else if (r === 'cancelled') {
    document.title = 'Payment not completed · DayCasion';
    set('ret-h', 'Payment not completed');
    set('ret-p', 'No payment was made. Your approved book is saved. You can pay for it in My Keepsakes in the DayCasion app while its price is guaranteed.');
  }
  // phones and tablets: the app can be opened from here too
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) document.getElementById('ret-app').hidden = false;
})();
