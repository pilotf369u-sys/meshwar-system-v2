(() => {
  const productModal = document.getElementById('productModal');
  if (productModal) {
    let dirty = false;
    let beganOnBackdrop = false;
    const markDirty = event => {
      if (event.isTrusted && !productModal.classList.contains('hidden')) dirty = true;
    };
    productModal.addEventListener('input', markDirty);
    productModal.addEventListener('change', markDirty);
    productModal.addEventListener('pointerdown', event => {
      beganOnBackdrop = event.target === productModal;
    });
    productModal.addEventListener('click', event => {
      const backdropClick = beganOnBackdrop && event.target === productModal;
      beganOnBackdrop = false;
      if (!backdropClick || productModal.classList.contains('hidden')) return;
      if (dirty && !window.confirm('عندك تعديلات غير محفوظة. تغلق نافذة المنتج؟')) return;
      window.closeProductModal();
    });
    new MutationObserver(() => {
      if (productModal.classList.contains('hidden')) {
        dirty = false;
        beganOnBackdrop = false;
      }
    }).observe(productModal, {attributes:true, attributeFilter:['class']});
  }

  const nav = document.querySelector('.vendor-main-tabs');
  const main = nav?.parentElement;
  if (!main) return;

  const icons = {
    orders: 'M4 7h16v13H4z M8 7V5h8v2 M9 12h6m-6 4h6',
    products: 'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10',
    categories: 'M3 5h8l9 9-6 6-9-9z M7 8h.01',
    finance: 'M4 6h14v13H4z M18 10h3v5h-6v-5z',
    growth: 'M4 19V6m0 13h16 M7 15l4-4 4 2 5-7',
    adResults: 'M4 10h5l10-5v14l-10-5H4z M7 14l2 5',
    notifications: 'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5z M10 20h4',
    deals: 'M4 10h16v10H4z M3 6h18v4H3z M12 6v14 M12 6c-6 0-5-5-2-3l2 3c6 0 5-5 2-3z',
    dealsHistory: 'M5 4h14v16H5z M8 8h8m-8 4h8m-8 4h5',
    rewards: 'M12 3l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
    pl: 'M4 20h16 M7 16v-5m5 5V5m5 11V8',
    promotions: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M19 15v5m-2.5-2.5h5',
    shipping: 'M3 5h12v12H3z M15 10h4l3 4v3h-7 M7 17a2 2 0 1 0 4 0m6 0a2 2 0 1 0 4 0'
  };
  function icon(path) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('vendor-sidebar-icon');
    const line = document.createElementNS(ns, 'path');
    line.setAttribute('d', path);
    svg.append(line);
    return svg;
  }

  function decorateTabs() {
    for (const button of nav.querySelectorAll('.vendor-main-tab:not([data-sidebar-tab])')) {
      const nodes = [...button.childNodes].filter(node => node.nodeType === Node.TEXT_NODE);
      const label = nodes.map(node => node.textContent).join(' ').replace(/^[^\p{L}\p{N}]+/u, '').trim();
      if (!label) continue;
      const caption = document.createElement('span');
      caption.className = 'vendor-sidebar-label';
      caption.textContent = label;
      button.title = label;
      button.setAttribute('aria-label', label);
      button.dataset.sidebarTab = '';
      nodes.forEach(node => node.remove());
      button.prepend(icon(icons[button.id.replace('vendorTabBtn-', '')] || icons.orders), caption);
    }
  }

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'vendor-sidebar-toggle';
  toggle.append(icon('M4 5h16v14H4z M15 5v14 M10 9l-3 3 3 3'));
  toggle.addEventListener('click', () => {
    const collapsed = main.classList.toggle('vendor-sidebar-collapsed');
    toggle.setAttribute('aria-expanded', String(!collapsed));
    const label = collapsed ? 'توسيع القائمة' : 'طي القائمة';
    toggle.title = label;
    toggle.setAttribute('aria-label', label);
  });
  toggle.title = 'طي القائمة';
  toggle.setAttribute('aria-label', toggle.title);
  toggle.setAttribute('aria-expanded', 'true');
  nav.prepend(toggle);
  decorateTabs();
  new MutationObserver(decorateTabs).observe(nav, {childList: true, subtree: true});
  main.classList.add('vendor-sidebar-layout');
})();
