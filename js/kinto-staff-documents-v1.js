/* Staff document windows: request only blank documents from the owning same-origin shell. */
(function(){
  'use strict';
  const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  // Build 10 injects a second mobile stylesheet into the web page. The website
  // now owns the tested staff layout; disable only this presentation override.
  const staffPath=/\/(vendor-dashboard-v2|employee-dashboard)\.html$/.test(location.pathname);
  function useWebLayout(){
    const injected=document.getElementById('kinto-ios-compact-layout');
    if(!injected||!staffPath)return;
    document.documentElement.dataset.kintoStaffNative='1';
    injected.remove();
  }
  if(staffPath&&isIOS()){
    useWebLayout();
    new MutationObserver(useWebLayout).observe(document.head||document.documentElement,{childList:true});
  }
  function isAppFrame(requester){
    return requester.document.documentElement.dataset.kintoStaffNative==='1'||
      (isIOS()&&!/Safari|CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent));
  }
  let activePreview=null;
  function previewDocument(features){
    activePreview?.close();
    const overlay=document.createElement('section');
    overlay.setAttribute('role','dialog');overlay.setAttribute('aria-label','معاينة المستند');overlay.setAttribute('aria-modal','true');
    overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#0a2f23;display:flex;flex-direction:column;align-items:stretch;padding:8px;gap:8px;box-sizing:border-box;color:#fff;font:14px Tahoma,Arial,sans-serif;direction:rtl';
    const toolbar=document.createElement('div');toolbar.style.cssText='display:flex;gap:8px;flex:0 0 auto;align-items:center';
    const print=document.createElement('button');print.type='button';print.textContent='فتح للطباعة / PDF';print.style.cssText='flex:1;min-height:44px;border:0;border-radius:9px;background:#047857;color:white;font:bold 16px Tahoma,Arial';
    const close=document.createElement('button');close.type='button';close.textContent='إغلاق';close.style.cssText='min-height:44px;padding:0 16px;border:0;border-radius:9px;background:#9f1239;color:white;font:bold 16px Tahoma,Arial';
    const status=document.createElement('div');status.setAttribute('role','status');status.style.cssText='font-size:12px;text-align:center';status.textContent='معاينة المستند واختيار إعدادات الطباعة';
    const frame=document.createElement('iframe');frame.title='معاينة المستند';frame.style.cssText='display:block;flex:1 1 0;width:100%;min-height:0;border:0;background:#fff';
    toolbar.append(print,close);overlay.append(toolbar,status,frame);document.body.appendChild(overlay);
    const handle={
      get document(){return frame.contentDocument},
      get closed(){return !overlay.isConnected},
      close(){overlay.remove();if(activePreview===handle)activePreview=null},
      focus(){frame.focus()},
      print(){status.textContent='اضغط فتح للطباعة / PDF في أعلى الشاشة'}
    };
    activePreview=handle;close.addEventListener('click',()=>handle.close());
    print.addEventListener('click',()=>{
      const source=handle.document;
      if(!source?.body||!source.body.innerText.trim()||source.body.innerText.trim().startsWith('جاري تجهيز الفاتورة')){
        status.textContent='جاري تجهيز المستند، حاول بعد لحظة';return;
      }
      // This is a real tap within the main frame, not a popup from its child.
      const popup=window.open('','_blank',features);
      if(!popup){status.textContent='تعذر فتح نافذة الطباعة. حاول مجدداً.';return}
      try{
        const copy=source.documentElement.cloneNode(true);
        copy.querySelectorAll('script').forEach(node=>node.remove());
        // Preserve the chosen thermal-label paper size and rendered barcodes.
        copy.querySelectorAll('select').forEach((node,i)=>{const current=source.querySelectorAll('select')[i];if(current)Array.from(node.options).forEach(option=>{option.toggleAttribute('selected',option.value===current.value)})});
        popup.document.open();popup.document.write('<!doctype html>'+copy.outerHTML);popup.document.close();
      }catch(_){try{popup.close()}catch(_){}status.textContent='تعذر تجهيز نافذة الطباعة'}
    });
    return handle;
  }
  function shellFrame(){
    if(window!==window.top)return null;
    const path=location.pathname.split('/').pop();
    if(path==='vendor-dashboard.html')return {frame:document.getElementById('vendorFrame'),path:'vendor-dashboard-v2.html'};
    if(path==='external-shipping-shell.html'){
      const screen=new URLSearchParams(location.search).get('screen');
      if(screen==='employee'||screen==='world_employee')return {frame:document.getElementById('app'),path:'employee-dashboard.html'};
    }
    return null;
  }
  window.KintoStaffDocuments={
    isIOS,
    openFromFrame(requester,features){
      const owner=shellFrame();
      if(!isIOS()||!owner||owner.frame?.contentWindow!==requester)return null;
      try{
        if(requester.location.origin!==location.origin||requester.location.pathname!==new URL(owner.path,location.href).pathname)return null;
      }catch(_){return null}
      if(isAppFrame(requester))return previewDocument(features);
      return window.open('','_blank',features);
    },
    open(features){
      if(isIOS()&&window!==window.top){
        try{
          if(window.parent===window.top&&window.parent.location.origin===location.origin&&window.parent.KintoStaffDocuments){
            const popup=window.parent.KintoStaffDocuments.openFromFrame(window,features);
            if(popup){if(window.JsBarcode)try{popup.JsBarcode=window.JsBarcode}catch(_){}return popup}
          }
        }catch(_){}
      }
      return window.open('','_blank',features);
    }
  };
})();
