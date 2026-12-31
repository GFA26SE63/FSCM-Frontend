const toolbarCss = `
.print-toolbar { display:flex; justify-content:flex-end; max-width:760px; margin:0 auto 20px; }
.print-button { display:inline-flex; align-items:center; justify-content:center; gap:6px; height:38px; padding:0 14px;
  border:1px solid #cbd5e3; border-radius:8px; background:#fff; color:#14233d;
  font:600 13.5px "Segoe UI",system-ui,sans-serif; cursor:pointer; white-space:nowrap; }
.print-button:hover { background:#f6f8fc; border-color:#a8b9d3; }
.print-button:focus-visible { outline:2px solid #235bd8; outline-offset:2px; }
.print-button svg { flex:none; }
@media print { .print-toolbar { display:none !important; } }
`;

/** Format the preview controls, including HTML returned by older backend deployments. */
export function formatInvoicePrintDocument(html: string): string {
  const document = new DOMParser().parseFromString(html, 'text/html');
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
    .filter(button => /\bprint\s*\(/.test(button.getAttribute('onclick') ?? ''));
  const button = buttons[0] ?? document.createElement('button');
  buttons.slice(1).forEach(duplicate => duplicate.remove());
  let toolbar = button.closest('.print-toolbar');
  if (!toolbar) {
    toolbar = document.createElement('div');
    toolbar.className = 'print-toolbar';
    if (button.parentNode) button.before(toolbar);
    else document.body.prepend(toolbar);
    toolbar.append(button);
  }
  button.type = 'button';
  button.className = 'print-button';
  button.setAttribute('onclick', 'window.print()');
  button.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/></svg><span>In / Lưu PDF</span>`;
  document.getElementById('fscm-invoice-print-controls')?.remove();
  const style = document.createElement('style');
  style.id = 'fscm-invoice-print-controls';
  style.textContent = toolbarCss;
  document.body.append(style);
  return '<!doctype html>\n' + document.documentElement.outerHTML;
}
