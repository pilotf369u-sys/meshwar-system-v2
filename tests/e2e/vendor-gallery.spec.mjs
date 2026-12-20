import {test,expect} from '@playwright/test';
import {installMocks,openVendor,frameWindow} from './helpers.mjs';
test.describe.configure({mode:'parallel'});
for(const width of [390,1280])test('vendor gallery '+width,async({page})=>{
 await page.setViewportSize({width,height:850});
 await installMocks(page);
 page.on('dialog',d=>d.accept());
 const vendor=await openVendor(page,{authenticated:true});
 await expect.poll(()=>frameWindow(page,()=>Boolean(window.__mwVendorProductSaveCompleteV34))).toBe(true);
 await frameWindow(page,async()=>{
   const p=window.__MESH_E2E_DB.local_products.find(p=>p.id==='p-1');
   p.cost_price=2;
   p.image_url='/one.jpg';
   p.options={...p.options,images:['/one.jpg','/two.jpg']};
   const rt=window.MeshwarVendorRuntime;
   rt.uploadProductImage=async f=>'/'+f.name;
   await rt.loadProducts();
   window.editProduct('p-1');
 });
 const grid=vendor.locator('#imagePreviewContainer'),photos=grid.locator('img');
 await expect(photos).toHaveCount(2);
 await photos.first().click();
 await expect(vendor.locator('#vendorPhotoViewer')).toBeVisible();
 await vendor.locator('#vendorPhotoViewer button').click();
 const pick=name=>vendor.locator('#productImageFile').setInputFiles({name,mimeType:'image/png',buffer:Buffer.from('test')});
 await pick('a.png');await pick('b.png');
 await expect(photos).toHaveCount(4);
 await grid.getByText('اجعلها الرئيسية').last().click();
 await vendor.locator('#mwProductCostPrice').fill('2');
 await vendor.getByRole('button',{name:'حفظ المنتج'}).click();
 await expect(vendor.locator('#productModal')).toBeHidden();
 const saved=await frameWindow(page,()=>window.__MESH_E2E_DB.local_products.find(p=>p.id==='p-1'));
 expect(saved.image_url).toBe('/b.png');
 expect(saved.options.images).toEqual(expect.arrayContaining(['/b.png','/a.png','/one.jpg','/two.jpg']));
 await frameWindow(page,async()=>{await window.MeshwarVendorRuntime.loadProducts();window.editProduct('p-1')});
 await expect(photos.first()).toHaveAttribute('src','/b.png');
 await pick('other.png');
 await frameWindow(page,()=>{
   const next=window.MeshwarVendorRuntime.getProducts().find(p=>p.id!=='p-1');
   next.image_url='/different.jpg';
   next.options={};
   window.editProduct(next.id);
 });
 await expect(photos).toHaveCount(1);
 await expect(photos.first()).toHaveAttribute('src','/different.jpg');
 await frameWindow(page,()=>window.closeProductModal());
 await vendor.getByRole('button',{name:/منتج جديد/}).click();
 await expect(vendor.locator('#productModal')).toBeVisible();
 await expect(photos).toHaveCount(0);
 await pick('first.png');await pick('second.png');
 await expect(photos).toHaveCount(2);
 await grid.getByText('إزالة').first().click();
 await expect(photos).toHaveCount(1);
 await pick('third.png');
 await grid.getByText('اجعلها الرئيسية').click();
 await vendor.locator('#productName').fill('Gallery item');
 await vendor.locator('#mwProductCostPrice').fill('2');
 await vendor.locator('#productBasePrice').fill('5');
 await vendor.locator('#productStock').fill('4');
 await vendor.getByRole('button',{name:'حفظ المنتج'}).click();
 await expect(vendor.locator('#productModal')).toBeHidden();
 const added=await frameWindow(page,()=>window.__MESH_E2E_DB.local_products.find(p=>p.product_name==='Gallery item'));
 expect(added.image_url).toBe('/third.png');
 expect(added.options.images).toEqual(['/third.png','/second.png']);
});

test('mobile photo goes through media ticket, storage, write and reload',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await installMocks(page);
 const errors=[];
 page.on('dialog',async d=>{errors.push(d.message());await d.accept()});
 const vendor=await openVendor(page,{authenticated:true});
 await expect.poll(()=>frameWindow(page,()=>!!window.__mwVendorProductSaveCompleteV34)).toBe(true);
 await frameWindow(page,async()=>{
   const p=window.__MESH_E2E_DB.local_products.find(p=>p.id==='p-1');
   p.image_url='/old.png';p.cost_price=2;p.options={...p.options,images:['/old.png']};
   const rt=window.MeshwarVendorRuntime;
   const original=window.fetch;
   window.photoSteps=[];
   window.fetch=async(url,init)=>{
     if(!String(url).endsWith('/vendor_create_media_upload_session_v1'))return original(url,init);
     const body=JSON.parse(init.body);
     window.photoSteps.push(body.p_mime_type);
     return Response.json({bucket:'product-images',path:'new.png',mime_type:'image/png'});
   };
   rt.sb.storage.from=bucket=>({
     upload:async(path,file)=>{window.photoSteps.push([bucket,path,file.name,(await file.arrayBuffer()).byteLength]);return {error:null}},
     getPublicUrl:path=>({data:{publicUrl:'/'+path}})
   });
   await rt.loadProducts();
   window.editProduct('p-1');
 });
 const buffer=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
 const input=vendor.locator('#productImageFile');
 await input.setInputFiles({name:'new.png',mimeType:'image/png',buffer});
 await vendor.locator('#imagePreviewContainer').getByText('اجعلها الرئيسية').click();
 expect(await input.evaluate(e=>e.files[0]?.name)).toBe('new.png');
 await vendor.locator('#mwProductCostPrice').fill('2');
 await vendor.getByRole('button',{name:'حفظ المنتج'}).click();
 await expect.poll(()=>frameWindow(page,()=>window.photoSteps)).toEqual(['image/png',['product-images','new.png','new.png',buffer.length]]);
 expect(errors).toEqual([]);
 await expect(vendor.locator('#productModal')).toBeHidden();
 await frameWindow(page,async()=>{await window.MeshwarVendorRuntime.loadProducts();window.editProduct('p-1')});
 const photos=vendor.locator('#imagePreviewContainer img');
 await expect(photos).toHaveCount(2);
 await expect(photos.first()).toHaveAttribute('src','/new.png');
 await expect(photos.last()).toHaveAttribute('src','/old.png');
});

test('old server cover keeps the selected image and editor open',async({page})=>{
 await installMocks(page);
 const errors=[];
 page.on('dialog',async d=>{errors.push(d.message());await d.accept()});
 const vendor=await openVendor(page,{authenticated:true});
 await expect.poll(()=>frameWindow(page,()=>!!window.__mwVendorProductSaveCompleteV34)).toBe(true);
 await frameWindow(page,async()=>{
   const rt=window.MeshwarVendorRuntime;
   const p=window.__MESH_E2E_DB.local_products.find(p=>p.id==='p-1');
   p.image_url='/old.png';p.cost_price=2;
   rt.uploadProductImage=async()=>'/new.png';
   await rt.loadProducts();window.editProduct('p-1');
   window.__MESH_E2E_BEFORE_PRODUCT_WRITE=args=>{
     if(args.p_patch.image_url==='/new.png')args.p_patch.image_url='/old.png';
   };
 });
 await vendor.locator('#productImageFile').setInputFiles({name:'new.png',mimeType:'image/png',buffer:Buffer.from('test')});
 await vendor.locator('#imagePreviewContainer').getByText('اجعلها الرئيسية').last().click();
 await vendor.locator('#mwProductCostPrice').fill('2');
 await vendor.getByRole('button',{name:'حفظ المنتج'}).click();
 await expect.poll(()=>errors.join(' ')).toContain('لم يؤكد الخادم');
 await expect(vendor.locator('#productModal')).toBeVisible();
 expect(await vendor.locator('#productImageFile').evaluate(e=>e.files[0]?.name)).toBe('new.png');
});
