package com.kinto.trendyollab;
import android.app.*;import android.os.*;import android.content.*;import android.net.Uri;import android.graphics.Color;import android.view.*;import android.webkit.*;import android.widget.*;import android.print.*;import android.database.Cursor;import android.provider.OpenableColumns;import org.json.*;import java.util.*;

/** KINTO account browser. External retailer documents never load in this process. */
public class MainActivity extends Activity {
 private KintoPlayUpdates playUpdates;
 private LaunchOverlay launch;private boolean launchNavigationFailed;
 private WebView web;private TextView status;private FrameLayout surface;private final ArrayList<WebView> popupViews=new ArrayList<>();private final ArrayList<View> popupPanels=new ArrayList<>();private View fullVideo;private WebChromeClient.CustomViewCallback fullVideoCallback;private ValueCallback<Uri[]> upload;private boolean expectedFixture;
 private static final int SHOP=21,FILE=22;private static final String HOME="https://shopkinto.com/",DRAFTS="preview_global_orders_v1";
 @Override public void onCreate(Bundle state){super.onCreate(state);expectedFixture=state!=null&&state.getBoolean("expectedFixture",false);
  LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.rgb(6,59,50));
  root.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;});
  status=new TextView(this);status.setText("KINTO Preview — الموقع حي؛ الطلب العالمي التجريبي محلي فقط");status.setTextColor(Color.WHITE);status.setTextSize(12);status.setPadding(12,8,12,6);
  ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient(){@Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest r){return bundledReview(r.getUrl());}});
  web=new WebView(this);web.addJavascriptInterface(new KintoShareBridge(),"KintoNativeShare");root.addView(web,new LinearLayout.LayoutParams(-1,0,1));surface=new FrameLayout(this);surface.addView(root);setContentView(surface);
  playUpdates=new KintoPlayUpdates(this);
  if(Build.VERSION.SDK_INT>=31)getSplashScreen().setOnExitAnimationListener(view->{view.remove();if(launch!=null)launch.start();});
  if(state==null)launch=new LaunchOverlay(surface,()->{launchNavigationFailed=false;web.reload();});
  WebSettings s=web.getSettings();s.setUserAgentString(s.getUserAgentString()+" KINTOHybrid/0.21");s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setSupportMultipleWindows(true);s.setJavaScriptCanOpenWindowsAutomatically(true);s.setMediaPlaybackRequiresUserGesture(true);
  CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
  web.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){if(r.isForMainFrame()&&"kinto-app".equals(r.getUrl().getScheme())&&"world-submitted".equals(r.getUrl().getHost())){if(accountUrl(v.getUrl()))acknowledgeWorldSubmission(r.getUrl());return true;}if(r.isForMainFrame()&&"kinto-app://print".equals(r.getUrl().toString())){printView(v);return true;}return r.isForMainFrame()&&!route(r.getUrl().toString());}
   @Override public void onPageFinished(WebView v,String u){if(accountUrl(u)){injectCompat(v);if(launch!=null&&!launchNavigationFailed)v.postVisualStateCallback(0,new WebView.VisualStateCallback(){@Override public void onComplete(long id){if(launch!=null&&!launchNavigationFailed)launch.ready();}});}}
   @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
    WebResourceResponse bundled=bundledReview(r.getUrl());if(bundled!=null)return bundled;
if(testExtra("webviewCompatFixture")&&r.getUrl().toString().equals("https://shopkinto.com/__kinto_fixture.mp4")){try{return new WebResourceResponse("video/mp4",null,getAssets().open("fixture-video.mp4"));}catch(Exception e){return null;}}return null;}
   @Override public void onPageStarted(WebView v,String u,android.graphics.Bitmap b){if(!accountUrl(u)){v.stopLoading();status.setText("تم منع صفحة خارجية من فتح جلسة KINTO");}}
   @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){if(r.isForMainFrame()){launchNavigationFailed=true;if(launch!=null)launch.fail("تعذر الاتصال بـ KINTO. تحقق من الإنترنت وأعد المحاولة.");status.setText("تعذر تحميل KINTO — تحقق من الإنترنت ثم اختر تحديث من القائمة");}}
  });
  web.setWebChromeClient(chromeClient());
  web.setDownloadListener((url,ua,disposition,mime,length)->{if(!accountUrl(url)){external(url);return;}try{android.app.DownloadManager.Request req=new android.app.DownloadManager.Request(Uri.parse(url));String cookie=CookieManager.getInstance().getCookie(url);if(cookie!=null)req.addRequestHeader("Cookie",cookie);req.addRequestHeader("User-Agent",ua);req.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);req.setDestinationInExternalFilesDir(this,Environment.DIRECTORY_DOWNLOADS,URLUtil.guessFileName(url,disposition,mime));((android.app.DownloadManager)getSystemService(DOWNLOAD_SERVICE)).enqueue(req);status.setText("بدأ تنزيل الملف من KINTO");}catch(Exception e){status.setText("تعذر التنزيل؛ استخدم فتح بالمتصفح من القائمة");}});
  if(WebViewUpdateGuard.showIfRequired(this))return;
  if(testExtra("webviewCompatFixture")){try{web.loadDataWithBaseURL(HOME+"__compat",asset("webview-regression.html"),"text/html","UTF-8",HOME+"__compat");}catch(Exception e){finish();}}
  else if(testExtra("acknowledgeReviewFixture")){try{JSONArray all=orders();if(all.length()==0)throw new IllegalStateException();for(int i=0;i<all.length();i++)if(!all.getJSONObject(i).optBoolean("fixture"))throw new IllegalStateException();String key=getIntent().getStringExtra("acknowledgeKeyFixture");if(key==null)key=getPreferences(MODE_PRIVATE).getString("world_batch_key_v1","");String page="<html><body>ACK_FIXTURE<script>location.href="+JSONObject.quote("kinto-app://world-submitted?requestKey="+Uri.encode(key))+";</script></body></html>";web.loadDataWithBaseURL(HOME+"__ack_fixture",page,"text/html","UTF-8",HOME+"__ack_fixture");}catch(Exception e){finish();}}
  else if(testExtra("bundledReviewFixture"))web.loadUrl(HOME+"__kinto_app_world_review_v9/index.html");
  else if(state==null||web.restoreState(state)==null)web.loadUrl(HOME);
 }
 private WebResourceResponse bundledReview(Uri uri){
 if(accountUrl(uri.toString())&&"/account-deletion.html".equals(uri.getPath())&&uri.getQueryParameter("online")==null){try{return new WebResourceResponse("text/html","UTF-8",getAssets().open("account-deletion.html"));}catch(Exception ignored){}}
 if(!testExtra("bundledReviewFixture"))return null;
 if(accountUrl(uri.toString())){String prefix="/__kinto_app_world_review_v9/",path=uri.getPath();if(path!=null&&path.startsWith(prefix)){String name=path.substring(prefix.length());if(Arrays.asList("index.html","css/kinto-world-workspace-v1.css","js/customer-session-v150.js","js/employee-session-v143.js","js/admin-session-v147.js","js/kinto-world-core-v1.js","js/kinto-world-workspace-v1.js","js/kinto-world-panels-v1.js","css/kinto-world-panels-v1.css").contains(name)){try{return new WebResourceResponse(name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":"application/javascript","UTF-8",getAssets().open("world-review/"+name));}catch(Exception e){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),new java.io.ByteArrayInputStream(new byte[0]));}}return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),new java.io.ByteArrayInputStream(new byte[0]));}}return null;
 }
 private String asset(String name)throws java.io.IOException{try(java.io.InputStream in=getAssets().open(name)){java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1)out.write(b,0,n);return out.toString("UTF-8");}}
 private void injectCompat(WebView v){try{v.evaluateJavascript(asset("kinto-webview-compat.js"),null);v.evaluateJavascript(asset("account-privacy-entry.js"),null);}catch(Exception e){Toast.makeText(this,"تعذر تهيئة توافق التطبيق",Toast.LENGTH_SHORT).show();}}
 // document.write can complete after the blank popup's navigation callbacks.
 // Retry only while this trusted popup is alive, then stop once its invoice is styled.
 private void prepareDocument(WebView v,int attempts){v.postDelayed(()->{
  if(!popupViews.contains(v))return;
  injectCompat(v);
  v.evaluateJavascript("Boolean(document.getElementById('kinto-app-invoice-layout'))",done->{if(!"true".equals(done)&&attempts>0)prepareDocument(v,attempts-1);});
 },500);}
 private void printView(WebView v){PrintManager pm=(PrintManager)getSystemService(PRINT_SERVICE);pm.print("KINTO",v.createPrintDocumentAdapter("KINTO"),new PrintAttributes.Builder().build());}
 private void closePopup(WebView v){int i=popupViews.indexOf(v);if(i<0)return;surface.removeView(popupPanels.remove(i));popupViews.remove(i);v.stopLoading();v.destroy();}
 private void hideVideo(){if(fullVideo==null)return;surface.removeView(fullVideo);fullVideo=null;getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);if(fullVideoCallback!=null){WebChromeClient.CustomViewCallback c=fullVideoCallback;fullVideoCallback=null;c.onCustomViewHidden();}}
 private WebChromeClient chromeClient(){return new WebChromeClient(){
  @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> c,FileChooserParams params){if(upload!=null)upload.onReceiveValue(null);upload=c;try{startActivityForResult(params.createIntent(),FILE);return true;}catch(Exception e){upload=null;return false;}}
  @Override public boolean onCreateWindow(WebView source,boolean dialog,boolean gesture,Message msg){
   if(!(accountUrl(source.getUrl())||popupViews.contains(source))||popupViews.size()>=3)return false;
   WebView child=new WebView(MainActivity.this);WebSettings s=child.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setUseWideViewPort(true);s.setLoadWithOverviewMode(false);s.setSupportMultipleWindows(true);s.setJavaScriptCanOpenWindowsAutomatically(true);s.setMediaPlaybackRequiresUserGesture(true);CookieManager.getInstance().setAcceptThirdPartyCookies(child,false);
   LinearLayout panel=new LinearLayout(MainActivity.this);panel.setOrientation(LinearLayout.VERTICAL);panel.setBackgroundColor(Color.WHITE);panel.setOnApplyWindowInsetsListener((view,insets)->{view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets;});LinearLayout tools=new LinearLayout(MainActivity.this);panel.addView(tools);
   TextView origin=new TextView(MainActivity.this);origin.setText("KINTO — معاينة مستند");origin.setTextColor(Color.rgb(6,59,50));tools.addView(origin,new LinearLayout.LayoutParams(0,-2,1));Button close=new Button(MainActivity.this);close.setText("إغلاق");close.setOnClickListener(x->closePopup(child));tools.addView(close);Button print=new Button(MainActivity.this);print.setText("طباعة / PDF");print.setOnClickListener(x->printView(child));tools.addView(print);panel.addView(child,new LinearLayout.LayoutParams(-1,0,1));popupViews.add(child);popupPanels.add(panel);surface.addView(panel,new FrameLayout.LayoutParams(-1,-1));panel.requestApplyInsets();
   child.setWebViewClient(new WebViewClient(){
    @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request){if(!request.isForMainFrame())return false;String u=request.getUrl().toString();if(u.equals("kinto-app://print")){printView(v);return true;}if(u.equals("about:blank")||accountUrl(u))return false;route(u);closePopup(v);return true;}
    @Override public void onPageStarted(WebView v,String u,android.graphics.Bitmap b){if(!u.equals("about:blank")&&!accountUrl(u)){v.stopLoading();closePopup(v);}}
    @Override public void onPageFinished(WebView v,String u){if(u.equals("about:blank")||accountUrl(u))injectCompat(v);if(accountUrl(u))origin.setText("KINTO — shopkinto.com");}
   });
   child.setWebChromeClient(chromeClient());((WebView.WebViewTransport)msg.obj).setWebView(child);msg.sendToTarget();prepareDocument(child,119);return true;
  }
  @Override public void onReceivedTitle(WebView v,String title){if(popupViews.contains(v))v.post(()->{if(popupViews.contains(v))injectCompat(v);});}
  @Override public void onProgressChanged(WebView v,int progress){if(progress==100&&(accountUrl(v.getUrl())||popupViews.contains(v)))injectCompat(v);}
  @Override public void onCloseWindow(WebView v){closePopup(v);}
  @Override public void onShowCustomView(View view,CustomViewCallback cb){if(fullVideo!=null){cb.onCustomViewHidden();return;}fullVideo=view;fullVideoCallback=cb;view.setBackgroundColor(Color.BLACK);surface.addView(view,new FrameLayout.LayoutParams(-1,-1));getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);}
  @Override public void onHideCustomView(){hideVideo();}
 };}
 @Override public boolean onKeyUp(int code,KeyEvent event){if(code==KeyEvent.KEYCODE_MENU){menu();return true;}return super.onKeyUp(code,event);}
 static boolean accountUrl(String u){try{java.net.URI x=new java.net.URI(u);return "https".equalsIgnoreCase(x.getScheme())&&"shopkinto.com".equalsIgnoreCase(x.getHost())&&x.getRawUserInfo()==null&&(x.getPort()==-1||x.getPort()==443);}catch(Exception e){return false;}}
 private boolean route(String u){if(accountUrl(u))return true;if(UrlPolicy.allowed(u)){openShop(u,false);return false;}external(u);return false;}
 private void external(String u){try{Uri x=Uri.parse(u);String s=x.getScheme();if(!Arrays.asList("https","tel","mailto","whatsapp").contains(s))throw new IllegalArgumentException();if("https".equals(s)&&"wa.me".equalsIgnoreCase(x.getHost())&&x.getPort()==-1&&x.getPath()!=null&&x.getPath().matches("/[1-9][0-9]{8,14}/?")){try{startActivity(new Intent(Intent.ACTION_VIEW,x).addCategory(Intent.CATEGORY_BROWSABLE));}catch(Exception e){status.setText("لا يوجد تطبيق لفتح واتساب");}return;}new AlertDialog.Builder(this).setMessage("فتح الرابط خارج التطبيق؟ لن تُنقل جلسة KINTO إلى المتصفح.").setPositiveButton("فتح",(d,w)->{try{startActivity(new Intent(Intent.ACTION_VIEW,x).addCategory(Intent.CATEGORY_BROWSABLE));}catch(Exception e){status.setText("لا يوجد تطبيق لفتح هذا الرابط");}}).setNegativeButton("إلغاء",null).show();}catch(Exception e){status.setText("الرابط غير مدعوم");}}
 private void add(LinearLayout n,String label,Runnable run){Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setTextSize(12);n.addView(b,new LinearLayout.LayoutParams(0,-2,1));b.setOnClickListener(v->run.run());}
 private void openShop(String u,boolean fixture){if(fixture&&!PreviewMode.enabled(this))return;expectedFixture=fixture;startActivityForResult(new Intent(this,ShoppingActivity.class).putExtra("fixture",fixture).putExtra("url",u),SHOP);}
 private void menu(){if(!PreviewMode.enabled(this)){new AlertDialog.Builder(this).setTitle("KINTO").setItems(new String[]{"تحديث KINTO","طباعة الصفحة / PDF","فتح KINTO في المتصفح","منتجات بانتظار الإرسال","الخصوصية وحذف الحساب"},(d,w)->{if(w==4)web.loadUrl(HOME+"account-deletion.html?online=1");if(w==0)web.reload();if(w==1)printView(web);if(w==2)external(web.getUrl());if(w==3)drafts(null);}).show();return;}previewMenu();}
 private boolean testExtra(String key){return PreviewMode.enabled(this)&&getIntent().getBooleanExtra(key,false);}
 private void previewMenu(){new AlertDialog.Builder(this).setTitle("KINTO Preview").setItems(new String[]{"تجربة كاملة ببيانات مصطنعة","تحديث KINTO","طباعة الصفحة / PDF","فتح KINTO في المتصفح","منتجات بانتظار الإرسال","تجربة هبسي بوردا ببيانات مصطنعة","تجربة زارا ببيانات مصطنعة","تجربة Madame Coco ببيانات مصطنعة","تجربة Mango ببيانات مصطنعة","تجربة MAD ببيانات مصطنعة","الخصوصية وحذف الحساب"},(d,w)->{if(w==10)web.loadUrl(HOME+"account-deletion.html");if(w==0)openShop("https://www.trendyol.com/fixture-p-123456",true);if(w==1)web.reload();if(w==2){PrintManager pm=(PrintManager)getSystemService(PRINT_SERVICE);pm.print("KINTO",web.createPrintDocumentAdapter("KINTO"),new PrintAttributes.Builder().build());}if(w==3)external(web.getUrl());if(w==4)drafts(null);if(w==5){expectedFixture=true;startActivityForResult(new Intent(this,ShoppingActivity.class).putExtra("fixture",true).putExtra("fixtureStore","hepsiburada"),SHOP);}if(w==6){expectedFixture=true;startActivityForResult(new Intent(this,ShoppingActivity.class).putExtra("fixture",true).putExtra("fixtureStore","zara"),SHOP);}if(w==7){expectedFixture=true;startActivityForResult(new Intent(this,ShoppingActivity.class).putExtra("fixture",true).putExtra("fixtureStore","madamecoco"),SHOP);}if(w==8){expectedFixture=true;startActivityForResult(new Intent(this,ShoppingActivity.class).putExtra("fixture",true).putExtra("fixtureStore","mango"),SHOP);}if(w==9){expectedFixture=true;startActivityForResult(new Intent(this,ShoppingActivity.class).putExtra("fixture",true).putExtra("fixtureStore","madparfum"),SHOP);}}).show();}
 private JSONArray orders(){try{return new JSONArray(getPreferences(MODE_PRIVATE).getString(DRAFTS,"[]"));}catch(Exception e){return new JSONArray();}}
 private void reviewProduct(String selectedId){
  JSONArray valid=new JSONArray(),ids=new JSONArray(),all=orders();
  try{for(int i=0;i<all.length();i++){JSONObject p=all.optJSONObject(i);if(p==null||!selectedId.equals(p.optString("testOrderCode")))continue;if(p.optBoolean("fixture")||!p.optBoolean("optionsConfirmed")||!UrlPolicy.product(p.optString("url")))continue;
   JSONObject entry=new JSONObject();for(String key:new String[]{"url","title","image","price","quantity","selectedOptions","optionsConfirmed"})entry.put(key,p.opt(key));entry.put("fixture",false);entry.put("pricingSource","admin-global-v1");valid.put(entry);ids.put(p.optString("testOrderCode"));}
   if(valid.length()==0){new AlertDialog.Builder(this).setMessage("أضف منتجًا فعليًا من المتجر أولًا. بيانات الاختبار المصطنعة لا تُرسل إلى الموظف.").setPositiveButton("حسنًا",null).show();return;}
   if(valid.length()!=1)throw new IllegalArgumentException();String signature=valid.toString(),key="";for(int i=0;i<all.length();i++){JSONObject p=all.getJSONObject(i);if(selectedId.equals(p.optString("testOrderCode"))){key=p.optString("requestKey");if(key.isEmpty()){key=UUID.randomUUID().toString();p.put("requestKey",key);if(!getPreferences(MODE_PRIVATE).edit().putString(DRAFTS,all.toString()).commit())throw new IllegalStateException();}break;}}if(key.isEmpty())throw new IllegalStateException();
   if(!getPreferences(MODE_PRIVATE).edit().putString("world_batch_key_v1",key).putString("world_batch_signature_v1",signature).putString("world_batch_ids_v1",ids.toString()).commit())throw new IllegalStateException();
   JSONObject batch=new JSONObject();batch.put("requestKey",key);batch.put("items",valid);String payload=batch.toString();if(payload.length()>150000)throw new IllegalArgumentException();
   web.loadUrl(HOME+"dashboard.html?tab=activeOrders#draft="+Uri.encode(payload));
  }catch(Exception e){status.setText("تعذر تجهيز المنتج للمراجعة. لم يرسل شيء");}
 }
 private void acknowledgeWorldSubmission(Uri receipt){
  String key=receipt.getQueryParameter("requestKey");if(key==null||!key.equals(getPreferences(MODE_PRIVATE).getString("world_batch_key_v1","")))return;
  try{JSONArray ids=new JSONArray(getPreferences(MODE_PRIVATE).getString("world_batch_ids_v1","[]"));Set<String> sent=new HashSet<>();for(int i=0;i<ids.length();i++)sent.add(ids.getString(i));JSONArray remaining=new JSONArray(),all=orders();for(int i=0;i<all.length();i++){JSONObject p=all.optJSONObject(i);if(p!=null&&!sent.contains(p.optString("testOrderCode")))remaining.put(p);}getPreferences(MODE_PRIVATE).edit().putString(DRAFTS,remaining.toString()).remove("world_batch_key_v1").remove("world_batch_signature_v1").remove("world_batch_ids_v1").commit();status.setText("تم إرسال الطلب للمراجعة");}catch(Exception ignored){}
 }
 private TextView draftText(String text,int size,int color){TextView v=new TextView(this);v.setText(text);v.setTextSize(size);v.setTextColor(color);v.setPadding(8,6,8,6);return v;}
 private android.graphics.drawable.GradientDrawable draftBackground(int color){android.graphics.drawable.GradientDrawable b=new android.graphics.drawable.GradientDrawable();b.setColor(color);b.setCornerRadius(20);return b;}
 private void removeDraft(String id){JSONArray keep=new JSONArray(),all=orders();for(int i=0;i<all.length();i++){JSONObject p=all.optJSONObject(i);if(p!=null&&!id.equals(p.optString("testOrderCode")))keep.put(p);}getPreferences(MODE_PRIVATE).edit().putString(DRAFTS,keep.toString()).commit();}
 private void drafts(String selectedId){
  JSONArray a=orders();int green=Color.rgb(10,47,35),gold=Color.rgb(239,209,133);LinearLayout panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(24,20,24,16);panel.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);panel.setBackground(draftBackground(green));
  panel.addView(draftText(selectedId==null?"منتجات بانتظار الإرسال":"تأكيد منتج واحد",20,gold));panel.addView(draftText("كل منتج يُرسل بطلب مستقل. الشحن بعد المراجعة والشراء بعد التسديد وحسب التوفر.",13,Color.rgb(209,223,214)));
  ScrollView scroll=new ScrollView(this);LinearLayout items=new LinearLayout(this);items.setOrientation(LinearLayout.VERTICAL);scroll.addView(items);panel.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
  AlertDialog dialog=new AlertDialog.Builder(this).setView(panel).create();int shown=0;
  for(int i=a.length()-1;i>=0;i--){JSONObject o=a.optJSONObject(i);if(o==null||selectedId!=null&&!selectedId.equals(o.optString("testOrderCode")))continue;shown++;final String id=o.optString("testOrderCode");LinearLayout card=new LinearLayout(this);card.setOrientation(LinearLayout.VERTICAL);card.setPadding(14,12,14,12);card.setBackground(draftBackground(Color.rgb(245,237,215)));LinearLayout.LayoutParams cp=new LinearLayout.LayoutParams(-1,-2);cp.setMargins(0,8,0,12);items.addView(card,cp);
   TextView title=draftText(o.optString("title"),16,green);title.setMaxLines(3);title.setEllipsize(android.text.TextUtils.TruncateAt.END);card.addView(title);JSONObject opts=o.optJSONObject("selectedOptions");String options=opts==null?"":("المقاس: "+opts.optString("size","—")+" • اللون: "+opts.optString("color","—"));card.addView(draftText(options+" • الكمية: "+o.optInt("quantity"),13,green));TextView amount=draftText(o.optString("convertedTotal")+" "+o.optString("displayCurrency")+" — بدون الشحن",18,green);amount.setTypeface(null,android.graphics.Typeface.BOLD);card.addView(amount);
   if(o.optBoolean("fixture"))card.addView(draftText("بيانات اختبار مصطنعة — لا تُرسل",12,Color.rgb(121,49,28)));
   Button send=new Button(this);send.setText("إكمال الطلب للمراجعة");send.setAllCaps(false);send.setTextColor(gold);send.setBackground(draftBackground(green));send.setOnClickListener(v->{dialog.dismiss();reviewProduct(id);});card.addView(send,new LinearLayout.LayoutParams(-1,-2));
   Button remove=new Button(this);remove.setText("حذف هذا المنتج من المسودة");remove.setAllCaps(false);remove.setOnClickListener(v->new AlertDialog.Builder(this).setMessage("حذف المسودة من الجهاز؟ هذا لا يلغي طلبًا أُرسل سابقًا.").setPositiveButton("حذف",(d,w)->{removeDraft(id);dialog.dismiss();drafts(null);}).setNegativeButton("إبقاء",null).show());card.addView(remove,new LinearLayout.LayoutParams(-1,-2));
  }
  if(shown==0)items.addView(draftText("لا توجد منتجات بانتظار الإرسال",15,gold));Button close=new Button(this);close.setText("متابعة التسوق");close.setAllCaps(false);close.setOnClickListener(v->dialog.dismiss());panel.addView(close,new LinearLayout.LayoutParams(-1,-2));dialog.show();android.view.Window window=dialog.getWindow();if(window!=null){window.setBackgroundDrawableResource(android.R.color.transparent);window.setLayout(getResources().getDisplayMetrics().widthPixels-32,(int)(getResources().getDisplayMetrics().heightPixels*.78));}
 }
 @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(request==FILE){if(upload!=null)upload.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result,data));upload=null;return;}if(request!=SHOP||result!=RESULT_OK||data==null)return;
  String nav=data.getStringExtra("navigation");if(nav!=null){
   if(!Arrays.asList("home","stores","cart","orders","chat","favorites","account").contains(nav))return;
   if(nav.equals("home")){web.loadUrl(HOME);return;}if(nav.equals("stores")){new AlertDialog.Builder(this).setTitle("المتاجر").setItems(new String[]{"المتاجر المحلية","المتاجر العالمية"},(d,which)->web.loadUrl(HOME+(which==0?"local-stores.html":"global-stores.html"))).setNegativeButton("إلغاء",null).show();return;}
   // Resolve the same customer navigation in the trusted KINTO renderer only.
   web.evaluateJavascript("(()=>{const action="+JSONObject.quote(nav)+";window.KintoMobileAppNavV319?.sync?.();const ids={cart:'kintoMobileCart',orders:'kintoMobileOrders',chat:'kintoMobileChat',favorites:'kintoMobileFavorites',account:'kintoMobileAccount'};const link=document.getElementById(ids[action]);if(link){link.click();return;}const id=String(window.getStoredCustomerId?.()||localStorage.getItem('meshwar_customer_id')||localStorage.getItem('viewingCustomerId')||'').trim();const logged=Boolean(id||window.KintoCustomerSessionV150?.read?.());if(!logged){location.href='login.html';return;}const q=new URLSearchParams(id?{customerId:id}:{});if(action==='account')q.set('openAccount','1');else q.set('tab',({cart:'drafts',orders:'activeOrders',chat:'chatHelp',favorites:'favorites'})[action]);location.href='dashboard.html?'+q;})()",null);return;
  }
  try{String raw=data.getStringExtra("product");if(raw==null||raw.length()>32768)throw new IllegalArgumentException();JSONObject p=new JSONObject(raw);if(!UrlPolicy.product(p.optString("url"))||!p.optBoolean("optionsConfirmed")||!p.optBoolean("testOnly")||p.optBoolean("fixture")!=expectedFixture||p.optString("title").length()>500)throw new IllegalArgumentException();
   String source=p.getString("pricingSource");if(expectedFixture&&!source.equals("synthetic-fixture"))throw new IllegalArgumentException();if(!expectedFixture&&!source.equals("admin-global-v1"))throw new IllegalArgumentException();Pricing.Snapshot snap=new Pricing.Snapshot(p.getString("sourcePerUsd"),p.getString("targetPerUsd"),p.getString("commissionPercent"),p.getString("sourceCurrency"),p.getString("displayCurrency"),source,p.getLong("pricingRevision"));String total=Pricing.total(p.getString("price"),p.getInt("quantity"),snap);if(!total.equals(p.getString("convertedTotal")))throw new IllegalArgumentException();
   p.put("testOrderCode","TEST-"+UUID.randomUUID().toString().toUpperCase(Locale.ROOT));p.put("requestKey",UUID.randomUUID().toString());p.put("createdAt",System.currentTimeMillis());p.put("serverSubmitted",false);JSONArray a=orders();if(a.length()>=100)throw new IllegalArgumentException();a.put(p);if(!getPreferences(MODE_PRIVATE).edit().putString(DRAFTS,a.toString()).commit())throw new IllegalStateException();status.setText("راجع المنتج وأكمل الطلب لإرساله للمراجعة");drafts(p.optString("testOrderCode"));
  }catch(Exception e){status.setText("تعذر التحقق من بيانات المنتج؛ لم يُضف الطلب");}
 }
 @Override protected void onSaveInstanceState(Bundle b){b.putBoolean("expectedFixture",expectedFixture);web.saveState(b);super.onSaveInstanceState(b);}
 @Override public void onBackPressed(){if(fullVideo!=null){hideVideo();return;}if(!popupViews.isEmpty()){WebView v=popupViews.get(popupViews.size()-1);if(v.canGoBack())v.goBack();else closePopup(v);return;}if(web.canGoBack())web.goBack();else super.onBackPressed();}
 @Override protected void onResume(){super.onResume();if(playUpdates!=null)playUpdates.onResume();}
 @Override protected void onDestroy(){if(playUpdates!=null)playUpdates.onDestroy();if(launch!=null)launch.dispose();if(upload!=null)upload.onReceiveValue(null);super.onDestroy();}
 private final class KintoShareBridge {
  @JavascriptInterface public void share(String title,String url){
   runOnUiThread(()->{
    try{
     Uri target=Uri.parse(url==null?"":url);
     if(!accountUrl(target.toString())){status.setText("رابط المشاركة غير مسموح");return;}
     String safeTitle=(title==null||title.trim().isEmpty())?"KINTO":title.trim();
     Intent send=new Intent(Intent.ACTION_SEND);
     send.setType("text/plain");
     send.putExtra(Intent.EXTRA_SUBJECT,safeTitle);
     send.putExtra(Intent.EXTRA_TEXT,safeTitle+" — KINTO 💚\n"+target.toString());
     startActivity(Intent.createChooser(send,"مشاركة عبر"));
    }catch(Exception e){status.setText("تعذر فتح قائمة المشاركة");}
   });
  }
 }

}
