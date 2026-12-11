// Candidate only. Signed-in customers can submit without emailing support.
(function (global) {
  'use strict';
  function start() {
    const session = global.KintoCustomerSessionV150?.read?.();
    const form = document.getElementById('deletionRequest');
    if (!session?.token || !form || !global.KintoDeletionCandidate) return;
    const parent = form.parentElement;
    const preview = document.getElementById('requestPreview');
    const oldInstructions = preview?.nextElementSibling;
    const holder = document.createElement('div');
    form.before(holder);
    form.hidden = true;
    if (preview) preview.hidden = true;
    if (oldInstructions?.tagName === 'P') oldInstructions.hidden = true;
    let client;
    async function getClient() {
      if (!client) {
        const {createClient} = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
        client = createClient('https://hsmmbloouskqdnptiiad.supabase.co', 'sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH');
      }
      return client;
    }
    global.KintoDeletionCandidate.mountCustomer({
      document, container: holder,
      readSession: () => global.KintoCustomerSessionV150.read(),
      getClient,
      confirm: text => global.confirm(text)
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})(window);
