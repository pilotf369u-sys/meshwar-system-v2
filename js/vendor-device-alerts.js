(()=>{
 'use strict';
 const state=document.getElementById('pushState'),button=document.getElementById('enablePush');
 const native=window.KintoVendorPush;
 function nativeDevice(action){
   return new Promise((resolve,reject)=>{
     const timer=setTimeout(reject,30000);
     native.onmessage=event=>{
       clearTimeout(timer);
       resolve(event.data?{endpoint:'fcm:'+event.data}:null);
     };
     native.postMessage(action);
   });
 }
 const supported=!!native||'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
 const runtime=()=>window.MeshwarVendorRuntime;
 let storeId,enabled=false,opened=false;
 const session=()=>window.MeshwarVendorV94?.session()?.token;
 function status(message){
   state.textContent=message;
   button.textContent=enabled?'إيقاف إشعارات الجهاز':'تفعيل إشعارات الجهاز';
   button.disabled=!supported;
 }
 async function subscribe(){
   button.disabled=true;
   let subscription;
   try{
     const token=session();
     if(!token)throw Error();
     if(native){
       const device=await nativeDevice(enabled?'check':'enable');
       if(!device){status('تحقق من السماح بإشعارات KINTO من إعدادات أندرويد');return}
       const {error}=await runtime().sb.rpc('vendor_device_v1',{p_session_token:token,p_device:device,p_enable:!enabled});
       if(error)throw error;
       enabled=!enabled;
       status(enabled?'إشعارات KINTO مفعّلة لهذا المتجر':'الإشعارات متوقفة');
       return;
     }
     if(!enabled&&await Notification.requestPermission()!=='granted'){
       status('السماح بالإشعارات مطلوب من إعدادات الجهاز');return;
     }
     const worker=await navigator.serviceWorker.register('./service-worker.js',{updateViaCache:'none'});
     await navigator.serviceWorker.ready;
     subscription=await worker.pushManager.getSubscription();
     if(!enabled&&!subscription){
       const {data,error}=await runtime().sb.rpc('vendor_push_key_v1',{p_session_token:token});
       if(error||!data)throw Error();
       subscription=await worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:data});
     }
     if(!subscription){enabled=false;status('الإشعارات متوقفة');return}
     const {error}=await runtime().sb.rpc('vendor_device_v1',{p_session_token:token,p_device:subscription.toJSON(),p_enable:!enabled});
     if(error)throw error;
     if(enabled)await subscription.unsubscribe();
     enabled=!enabled;
     status(enabled?'الإشعارات مفعّلة لهذا المتجر على الجهاز':'الإشعارات متوقفة');
   }catch{status('تعذّر ربط الإشعارات. تحقق من الإذن وإعدادات KINTO.')}
   finally{button.disabled=!supported}
 }
 button.onclick=subscribe;
 status(supported?'إذن الجهاز متاح عند الطلب':'إشعارات الويب غير مدعومة هنا. افتح KINTO بمتصفح يدعمها.');
 window.KintoDeviceAlerts={snapshot(id,rows){
   if(id!==storeId){
     storeId=id;enabled=false;
     if(supported){
       if(native){
         status('فعّل إشعارات KINTO للجهاز');
         nativeDevice('check').then(async device=>{
           if(!device||!session())return;
           const {data}=await runtime().sb.rpc('vendor_device_v1',{p_session_token:session(),p_device:device,p_enable:null});
           if(data===true&&id===storeId){enabled=true;status('إشعارات KINTO مفعّلة لهذا المتجر')}
         }).catch(()=>{});
       }else{
       status(Notification.permission==='denied'?'الإذن محظور في إعدادات الجهاز':'فعّل الإشعارات لهذه الجلسة');
       navigator.serviceWorker.getRegistration().then(r=>r?.pushManager.getSubscription()).then(async sub=>{
         if(!sub||!session())return;
         const {data}=await runtime().sb.rpc('vendor_device_v1',{p_session_token:session(),p_device:sub.toJSON(),p_enable:null});
         if(id===storeId&&data===true){enabled=true;status('الإشعارات مفعّلة لهذا المتجر على الجهاز')}
       }).catch(()=>{});
       }
     }
   }
   if(opened)return;
   const params=new URLSearchParams(window.parent.location.search);
   const order=params.get('vendorOrder');
   if(!order)return;
   const row=rows.find(o=>String(o._v95OrderId||o.id)===order);
   if(!row)return;
   opened=true;
   queueMicrotask(()=>{
     window.setVendorTab('orders');
     if(row._v95SegmentId)window.openV94VendorOrderDetails(row.id);
     else runtime().nativeOpenVendorOrderDetails(row.id);
   });
 }};
})();
