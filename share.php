<?php
declare(strict_types=1);
// Public share metadata only. No session, writes, customer information, or service-role key.
const KINTO_SHARE_ORIGIN = 'https://shopkinto.com';
const KINTO_SHARE_API = 'https://hsmmbloouskqdnptiiad.supabase.co';
const KINTO_SHARE_PUBLIC_KEY = 'sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH';
const KINTO_SHARE_FALLBACK = KINTO_SHARE_ORIGIN . '/images/kinto-footer-logo-v1563.png';

function kinto_share_encode(string $uuid): ?string {
    if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iD', $uuid)) return null;
    return rtrim(strtr(base64_encode(hex2bin(str_replace('-', '', $uuid))), '+/', '-_'), '=');
}
function kinto_share_decode(string $code): ?string {
    if (!preg_match('/^[A-Za-z0-9_-]{22}$/D', $code)) return null;
    $raw = base64_decode(strtr($code, '-_', '+/') . '==', true);
    if ($raw === false || strlen($raw) !== 16) return null;
    $hex = bin2hex($raw);
    $uuid = substr($hex,0,8).'-'.substr($hex,8,4).'-'.substr($hex,12,4).'-'.substr($hex,16,4).'-'.substr($hex,20);
    return kinto_share_encode($uuid) === $code ? $uuid : null;
}
function kinto_share_route(string $uri): ?array {
    $path = explode('?', $uri, 2)[0];
    if (!preg_match('~^/(p|s)/([A-Za-z0-9_-]{22})(/image)?$~D', $path, $m)) return null;
    $image = isset($m[3]) && $m[3] !== '';
    if ($image && $m[1] !== 's') return null;
    $uuid = kinto_share_decode($m[2]);
    return $uuid === null ? null : ['kind'=>$m[1], 'id'=>$uuid, 'code'=>$m[2], 'image'=>$image];
}
function kinto_share_text($value, string $fallback): string {
    $v = is_string($value) ? trim(preg_replace('/[\p{Cc}\p{Cf}]+/u', ' ', $value) ?? '') : '';
    if ($v === '') return $fallback;
    preg_match('/^.{1,120}/us', $v, $m);
    return $m[0] ?? $fallback;
}
function kinto_share_product_image($value): ?string {
    if (!is_string($value) || strlen($value)>2048 || preg_match('/[\x00-\x20\x7f\\\\]/', $value)) return null;
    $url = parse_url($value);
    if (!$url || ($url['scheme']??'')!=='https' || ($url['host']??'')!=='hsmmbloouskqdnptiiad.supabase.co'
        || isset($url['user']) || isset($url['pass']) || isset($url['port']) || isset($url['query']) || isset($url['fragment'])) return null;
    $path=$url['path']??'';
    if (strpos($path,'/storage/v1/object/public/product-images/')!==0 || preg_match('~(?:^|/)\.\.(?:/|$)~',rawurldecode($path))) return null;
    return $value;
}
function kinto_share_logo($value): ?array {
    if (!is_string($value) || strlen($value)>350000 || !preg_match('~^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$~D',$value,$m)) return null;
    $bytes=base64_decode($m[2],true);
    if ($bytes===false || strlen($bytes)>250000) return null;
    $info=@getimagesizefromstring($bytes);
    if (!$info || ($info['mime']??'')!=='image/'.$m[1] || $info[0]<1 || $info[1]<1 || $info[0]>4096 || $info[1]>4096) return null;
    return ['mime'=>$info['mime'],'bytes'=>$bytes,'width'=>$info[0],'height'=>$info[1]];
}
// Explicit projections and filters, fixed HTTPS host, no redirects, and no tokens from requests.
function kinto_share_read(string $table, array $params): ?array {
    if (!in_array($table,['local_products','kinto_local_stores_public_v1'],true) || !function_exists('curl_init')) throw new RuntimeException('catalog unavailable');
    $url=KINTO_SHARE_API.'/rest/v1/'.$table.'?'.http_build_query($params,'','&',PHP_QUERY_RFC3986);
    $ch=curl_init($url);
    $body='';
    curl_setopt_array($ch,[
        CURLOPT_HTTPHEADER=>['apikey: '.KINTO_SHARE_PUBLIC_KEY,'Accept: application/json'],
        CURLOPT_CONNECTTIMEOUT_MS=>1500,CURLOPT_TIMEOUT_MS=>3500,CURLOPT_FOLLOWLOCATION=>false,
        CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,
        CURLOPT_WRITEFUNCTION=>static function($ch,string $chunk) use (&$body): int {
            if (strlen($body)+strlen($chunk)>400000) return 0;
            $body.=$chunk;return strlen($chunk);
        }
    ]);
    $ok=curl_exec($ch);$status=(int)curl_getinfo($ch,CURLINFO_RESPONSE_CODE);curl_close($ch);
    if ($ok===false || $status!==200) throw new RuntimeException('catalog unavailable');
    $rows=json_decode($body,true);
    if (!is_array($rows)) throw new RuntimeException('catalog unavailable');
    return isset($rows[0]) && is_array($rows[0]) ? $rows[0] : null;
}
function kinto_share_store(string $id, callable $read, bool $logo): ?array {
    $fields='id,store_name,status,is_active'.($logo?',logo_url':'');
    $s=$read('kinto_local_stores_public_v1',['select'=>$fields,'id'=>'eq.'.$id,'status'=>'eq.active','limit'=>'1']);
    if (!$s || ($s['id']??'')!==$id || ($s['status']??'')!=='active' || ($s['is_active']??true)===false) return null;
    return $s;
}
function kinto_share_resolve(array $route, callable $read): ?array {
    $id=$route['id'];
    $canonical=KINTO_SHARE_ORIGIN.'/'.$route['kind'].'/'.$route['code'];
    if ($route['kind']==='s') {
        $s=kinto_share_store($id,$read,true);
        if (!$s) return null;
        $logo=kinto_share_logo($s['logo_url']??null);
        if ($route['image']) return $logo ? ['logo'=>$logo] : null;
        $name=kinto_share_text($s['store_name']??null,'متجر KINTO');
        return ['title'=>$name.' | KINTO','description'=>'تسوّق من '.$name.' عبر منصة KINTO.',
            'image'=>$logo ? $canonical.'/image' : KINTO_SHARE_FALLBACK,'canonical'=>$canonical,
            'target'=>KINTO_SHARE_ORIGIN.'/store.html?'.http_build_query(['storeId'=>$id],'','&',PHP_QUERY_RFC3986)];
    }
    $p=$read('local_products',['select'=>'id,store_id,product_name,image_url','id'=>'eq.'.$id,'limit'=>'1']);
    if (!$p || ($p['id']??'')!==$id || !is_string($p['store_id']??null) || kinto_share_encode($p['store_id'])===null) return null;
    $s=kinto_share_store($p['store_id'],$read,false);
    if (!$s) return null;
    $name=kinto_share_text($p['product_name']??null,'منتج من KINTO');
    $shop=kinto_share_text($s['store_name']??null,'متجر KINTO');
    return ['title'=>$name.' | KINTO','description'=>'شاهد المنتج من '.$shop.' على منصة KINTO.',
        'image'=>kinto_share_product_image($p['image_url']??null)??KINTO_SHARE_FALLBACK,'canonical'=>$canonical,
        'target'=>KINTO_SHARE_ORIGIN.'/store.html?'.http_build_query(['storeId'=>$p['store_id'],'productId'=>$id],'','&',PHP_QUERY_RFC3986)];
}
function kinto_share_escape(string $v): string {return htmlspecialchars($v,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
function kinto_share_html(array $meta, string $nonce): string {
    $h='kinto_share_escape';
    $title=$h($meta['title']);$desc=$h($meta['description']);$image=$h($meta['image']);$canonical=$h($meta['canonical']);$target=$h($meta['target']);
    $js=json_encode($meta['target'],JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT|JSON_UNESCAPED_SLASHES);
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        .'<title>'.$title.'</title><meta name="description" content="'.$desc.'"><link rel="canonical" href="'.$canonical.'">'
        .'<meta property="og:type" content="website"><meta property="og:site_name" content="KINTO"><meta property="og:locale" content="ar_AR">'
        .'<meta property="og:title" content="'.$title.'"><meta property="og:description" content="'.$desc.'"><meta property="og:url" content="'.$canonical.'">'
        .'<meta property="og:image" content="'.$image.'"><meta property="og:image:alt" content="'.$title.'">'
        .'<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'.$title.'"><meta name="twitter:description" content="'.$desc.'"><meta name="twitter:image" content="'.$image.'">'
        .'<style nonce="'.$h($nonce).'">body{margin:0;background:#0a2f23;color:#fff;font:16px/1.7 system-ui,sans-serif}main{max-width:360px;margin:auto;padding:44px 20px;text-align:center}img{width:min(100%,260px);max-height:260px;object-fit:contain;border-radius:12px}a{display:block;background:#e5b93f;color:#0a2f23;padding:12px;border-radius:12px;text-decoration:none;font-weight:700;margin-top:20px}h1{font-size:22px}</style></head>'
        .'<body><main><img src="'.$image.'" alt="'.$title.'"><h1>'.$title.'</h1><a href="'.$target.'">فتح في KINTO</a></main>'
        .'<script nonce="'.$h($nonce).'">location.replace('.$js.');</script></body></html>';
}
function kinto_share_error(int $status): void {
    http_response_code($status);
    header('Content-Type: text/html; charset=UTF-8');header('Cache-Control: no-store');
    header("Content-Security-Policy: default-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    if (($_SERVER['REQUEST_METHOD']??'GET')!=='HEAD') echo '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>KINTO</title><h1>'.($status===503?'المعاينة غير متاحة مؤقتاً':'الرابط غير متاح').'</h1><a href="'.KINTO_SHARE_ORIGIN.'/">العودة إلى KINTO</a></html>';
}
function kinto_share_main(): void {
    $method=$_SERVER['REQUEST_METHOD']??'GET';
    header('X-Content-Type-Options: nosniff');header('Referrer-Policy: no-referrer');
    if (!in_array($method,['GET','HEAD'],true)) {header('Allow: GET, HEAD');kinto_share_error(405);return;}
    $route=kinto_share_route($_SERVER['REQUEST_URI']??'');
    if (!$route) {kinto_share_error(404);return;}
    try {
        $meta=kinto_share_resolve($route,'kinto_share_read');
        if (!$meta) {kinto_share_error(404);return;}
        header('Cache-Control: public, max-age=120');header('X-Robots-Tag: noindex, follow');
        if (isset($meta['logo'])) {
            header('Content-Type: '.$meta['logo']['mime']);header('Content-Length: '.strlen($meta['logo']['bytes']));
            if ($method!=='HEAD') echo $meta['logo']['bytes'];
            return;
        }
        $nonce=base64_encode(random_bytes(18));
        header('Content-Type: text/html; charset=UTF-8');
        header("Content-Security-Policy: default-src 'none'; img-src https://shopkinto.com https://hsmmbloouskqdnptiiad.supabase.co; script-src 'nonce-$nonce'; style-src 'nonce-$nonce'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
        if ($method!=='HEAD') echo kinto_share_html($meta,$nonce);
    } catch(Throwable $e) {kinto_share_error(503);}
}
if (!defined('KINTO_SHARE_TEST')) kinto_share_main();
