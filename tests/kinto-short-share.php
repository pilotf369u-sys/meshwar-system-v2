<?php
declare(strict_types=1);
define('KINTO_SHARE_TEST',true);
require __DIR__.'/../share.php';
function check($ok,string $message):void{if(!$ok)throw new RuntimeException($message);}
$store='12345678-1234-4123-8123-123456789abc';
$product='aabbccdd-eeff-4123-8123-abcdef012345';
$png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZ0AAAAASUVORK5CYII=';
$publicImage=KINTO_SHARE_API.'/storage/v1/object/public/product-images/test.jpg';
$read=static function(string $table,array $params) use($store,$product,$png,$publicImage):?array {
    if($table==='local_products'){
        check($params['select']==='id,store_id,product_name,image_url','Product projection');
        return $params['id']==='eq.'.$product?['id'=>$product,'store_id'=>$store,'product_name'=>'منتج "<script>', 'image_url'=>$publicImage]:null;
    }
    check($table==='kinto_local_stores_public_v1'&&$params['status']==='eq.active','Store restriction');
    return $params['id']==='eq.'.$store?['id'=>$store,'store_name'=>'متجر تجريبي','status'=>'active','is_active'=>true,'logo_url'=>$png]:null;
};
foreach([$store,$product,'ffffffff-ffff-ffff-ffff-ffffffffffff','00000000-0000-0000-0000-000000000000'] as $uuid) {
    $code=kinto_share_encode($uuid);check(strlen($code)===22&&kinto_share_decode($code)===$uuid,'UUID round trip');
}
check(kinto_share_encode('bad')===null,'Malformed UUID rejected');
foreach(['/share.php','/p/abc','/p/'.str_repeat('A',21).'B','/p/'.kinto_share_encode($product).'/image','//s/'.kinto_share_encode($store),'/s/'.kinto_share_encode($store).'/extra'] as $bad)check(kinto_share_route($bad)===null,'Bad route: '.$bad);
$p=kinto_share_resolve(kinto_share_route('/p/'.kinto_share_encode($product).'?utm_source=test'),$read);
check($p['target']===KINTO_SHARE_ORIGIN.'/store.html?storeId='.$store.'&productId='.$product,'Existing product deep link preserved');
check($p['image']===$publicImage,'Product image');
check(strpos(kinto_share_html($p,'nonce'),'<script>')===false,'Title injection escaped');
check(strpos(kinto_share_html($p,'nonce'),'property="og:image" content="'.$publicImage.'"')!==false,'Server-side OG image');
check(strpos(kinto_share_html($p,'nonce'),'location.replace(')!==false,'Human redirect');
$s=kinto_share_resolve(kinto_share_route('/s/'.kinto_share_encode($store)),$read);
check($s['target']===KINTO_SHARE_ORIGIN.'/store.html?storeId='.$store,'Store deep link');
check($s['image']===$s['canonical'].'/image','Store logo absolute URL');
$logo=kinto_share_resolve(kinto_share_route('/s/'.kinto_share_encode($store).'/image'),$read);
check($logo['logo']['mime']==='image/png'&&$logo['logo']['width']===1,'Logo bytes');
check(kinto_share_logo('data:image/svg+xml;base64,PHN2Zz4=')===null,'SVG not served');
foreach(['http://evil.example/test.png','https://hsmmbloouskqdnptiiad.supabase.co.evil.example/storage/v1/object/public/product-images/test.jpg','https://hsmmbloouskqdnptiiad.supabase.co/storage/v1/object/public/private/test.jpg','https://hsmmbloouskqdnptiiad.supabase.co/storage/v1/object/public/product-images/../private/a.jpg','https://hsmmbloouskqdnptiiad.supabase.co/storage/v1/object/public/product-images/test.jpg?token=private'] as $bad)check(kinto_share_product_image($bad)===null,'Rejected non-public image URL');
$inactive=static function($table,$params) use($read){$r=$read($table,$params);if($table==='kinto_local_stores_public_v1'&&$r)$r['is_active']=false;return $r;};
check(kinto_share_resolve(kinto_share_route('/p/'.kinto_share_encode($product)),$inactive)===null,'Inactive store product hidden');
check(kinto_share_resolve(kinto_share_route('/s/'.kinto_share_encode($store)),$inactive)===null,'Inactive store hidden');
$missingImages=static function($table,$params) use($read){$r=$read($table,$params);if($r){$r['image_url']='';$r['logo_url']='';}return $r;};
check(kinto_share_resolve(kinto_share_route('/p/'.kinto_share_encode($product)),$missingImages)['image']===KINTO_SHARE_FALLBACK,'Product fallback image');
check(kinto_share_resolve(kinto_share_route('/s/'.kinto_share_encode($store)),$missingImages)['image']===KINTO_SHARE_FALLBACK,'Store fallback image');
echo "PHP share route, metadata, image and privacy tests PASS\n";
