/* V161: canonical finance screen for new independent orders only. */
(()=>{'use strict';
 const token=()=>window.KintoAdminSessionV147?.read?.()?.token||'';
 const toOrder=r=>{const s=r.commission_snapshot||{},id='v161:'+r.segment_id;return{id,_v161SegmentId:r.segment_id,order_code:r.order_code,total_price:Number(s.gross_amount??r.subtotal_local??0),currency:r.currency||s.currency||'IQD',created_at:r.created_at,details:{source:'local_store',store_id:r.store_id,store_name:r.store_name_snapshot,commission_rate:Number(s.commission_rate||0),vendor_other_deductions:Number(s.other_deductions||0),vendor_payment_status:s.vendor_payment_status||r.vendor_payment_status||'pending',vendor_paid_at:s.vendor_paid_at||null,vendor_finance_snapshot:s,vendor_finance_version:'v161'}}};
 // Actual full COD commissions are separate from payouts. Never use the payout status to infer commission payment.
 let codRows=[],codError='',codLoading=false;
 function renderCodCommissions(){
  const parent=document.getElementById('vendor-finance');if(!parent)return;
  let panel=document.getElementById('adminCodCommissionsV1');
  if(!panel){
   panel=document.createElement('details');panel.id='adminCodCommissionsV1';panel.style.cssText='margin-top:12px;padding:10px;border:1px solid #b99b5266;border-radius:12px';
   const archive=document.getElementById('adminSettlementArchiveV163');if(archive)parent.insertBefore(panel,archive);else parent.append(panel);
   document.getElementById('adminVendorStoreFilter')?.addEventListener('change',renderCodCommissions);
  }
  const sid=String(document.getElementById('adminVendorStoreFilter')?.value||'all');
  const rows=codRows.filter(r=>sid==='all'||String(r.store_id)===sid);
  const totals=new Map();
  for(const r of rows){const c=String(r.currency||'IQD');totals.set(c,(totals.get(c)||0)+Number(r.commission_amount||0))}
  const total=[...totals].map(([c,n])=>adminVendorFinanceMoney(n,c)).join(' / ')||'0';
  const heading='عمولات المنصة من التحصيل الكامل عند الاستلام';
  if(codLoading){panel.innerHTML='<summary>'+heading+' — جارٍ التحميل…</summary>';return}
  if(codError){panel.innerHTML='<summary>'+heading+' — تعذر التحميل</summary><p role="alert">'+esc(codError)+'</p>';return}
  panel.innerHTML='<summary style="font-weight:800;cursor:pointer">'+heading+' — '+esc(total)+'</summary><p class="mini">هذه عمولات محتسبة على المتاجر وليست مستحقات للتاجر على الإدارة. لا تُسجّل هنا تسويات العمولة المسددة.</p><div class="table-wrap"><table><thead><tr><th>رقم الطلب / المتجر</th><th>عمولة المنصة</th></tr></thead><tbody>'+rows.map(r=>'<tr><td><b>'+esc(r.order_code)+'</b><div class="mini">'+esc(r.store_name_snapshot||r.store_id)+'</div></td><td>'+esc(adminVendorFinanceMoney(r.commission_amount,r.currency||'IQD'))+(Number(r.kinto_coupon_discount)>0?'<div class="mini">كوبون KINTO: '+esc(adminVendorFinanceMoney(r.kinto_coupon_discount,r.currency||'IQD'))+' — يحتاج مراجعة مستقلة</div>':'')+'</td></tr>').join('')+(rows.length?'':'<tr><td colspan="2">لا توجد عمولات تحصيل كامل ضمن هذا المتجر.</td></tr>')+'</tbody></table></div>';
 }
 async function load(){const body=document.getElementById('adminVendorFinanceBody');if(body)body.innerHTML='<tr><td colspan="6">جارٍ تحميل تسويات الطلبات الجديدة…</td></tr>';codLoading=true;codError='';codRows=[];renderCodCommissions();try{await checkAdminRole();const sb=await ensureCustomerSupabase(),[finance,stores,cod]=await Promise.all([sb.rpc('admin_list_vendor_finance_v163',{p_session_token:token()}),sb.from('kinto_local_stores_public_v1').select('*').limit(2000),sb.rpc('admin_list_vendor_cod_commission_v1',{p_session_token:token()})]);if(finance.error)throw finance.error;if(stores.error)throw stores.error;adminVendorStoresMap=new Map((stores.data||[]).map(x=>[String(x.id),x]));adminVendorFinanceOrders=(finance.data||[]).map(toOrder);populateAdminVendorStoreFilter();renderAdminVendorFinance();codRows=Array.isArray(cod.data)?cod.data:[];codError=cod.error?.message||(!Array.isArray(cod.data)?'استجابة غير مكتملة':'')}catch(e){codError=e.message||String(e);if(body)body.innerHTML='<tr><td colspan="6" style="color:red">'+esc(e.message||e)+'</td></tr>'}finally{codLoading=false;renderCodCommissions()}}
 async function save(encoded){try{await checkAdminRole();const o=adminVendorFinanceOrders.find(x=>String(x.id)===decodeURIComponent(encoded));if(!o?._v161SegmentId)throw new Error('لم تعد التسوية موجودة.');const other=Number(document.getElementById('adminVendorOther-'+encoded)?.value||0),status=String(document.getElementById('adminVendorPay-'+encoded)?.value||'pending');if(!Number.isFinite(other)||other<0)throw new Error('قيمة أخرى غير صالحة.');const sb=await ensureCustomerSupabase(),{error}=await sb.rpc('admin_save_vendor_finance_v161',{p_session_token:token(),p_segment_id:o._v161SegmentId,p_other:other,p_payment_status:status});if(error)throw error;await load()}catch(e){alert('تعذر حفظ التسوية: '+(e.message||e))}}
 window.loadAdminVendorFinance=load;window.saveAdminVendorSettlement=save;
})();