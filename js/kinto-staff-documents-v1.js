/* Staff document windows: request only blank documents from the owning same-origin shell. */
(function(){
  'use strict';
  const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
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
