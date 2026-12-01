BEGIN;

ALTER TABLE public.store_categories ADD COLUMN logo_data text;
ALTER TABLE public.store_categories ADD CONSTRAINT store_categories_logo_data_check
  CHECK (logo_data IS NULL OR (
    parent_id IS NULL
    AND octet_length(logo_data) <= 16384
    AND logo_data ~ '^data:image/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$'
  ));

CREATE OR REPLACE FUNCTION public.kinto_category_write_session_v1(p_session_token text,p_action text,p_id uuid,p_patch jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,private,extensions,pg_temp AS $$
DECLARE sid uuid:=private.require_vendor_session(p_session_token); old_row public.store_categories%ROWTYPE; next_row public.store_categories%ROWTYPE;
BEGIN
 IF p_action NOT IN ('insert','update','delete') OR p_action IS NULL OR jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR EXISTS(
 SELECT FROM jsonb_object_keys(p_patch) k WHERE k<>ALL(ARRAY['store_id','parent_id','name','slug','sort_order','is_visible','updated_at','logo_data'])) THEN RAISE EXCEPTION 'CATEGORY_PATCH_DENIED'; END IF;
 IF p_patch ? 'store_id' AND p_patch->>'store_id' IS DISTINCT FROM sid::text THEN RAISE EXCEPTION 'CATEGORY_STORE_DENIED'; END IF;
 IF p_action<>'insert' THEN SELECT * INTO old_row FROM public.store_categories WHERE id=p_id AND store_id=sid FOR UPDATE;IF NOT FOUND THEN RETURN '[]';END IF; END IF;
 IF p_action='delete' THEN DELETE FROM public.store_categories WHERE id=old_row.id AND store_id=sid RETURNING * INTO next_row;RETURN jsonb_build_array(to_jsonb(next_row)); END IF;
 next_row:=jsonb_populate_record(old_row,p_patch||jsonb_build_object('store_id',sid));
 IF coalesce(trim(next_row.name),'')='' OR coalesce(trim(next_row.slug),'')='' OR length(next_row.name)>200 OR length(next_row.slug)>200 THEN RAISE EXCEPTION 'CATEGORY_NAME_INVALID'; END IF;
 IF next_row.parent_id IS NOT NULL AND (next_row.parent_id=p_id OR NOT EXISTS(SELECT FROM public.store_categories WHERE id=next_row.parent_id AND store_id=sid AND parent_id IS NULL)
 OR EXISTS(SELECT FROM public.store_categories WHERE parent_id=p_id)) THEN RAISE EXCEPTION 'CATEGORY_PARENT_INVALID'; END IF;
 IF next_row.parent_id IS NOT NULL THEN next_row.logo_data:=NULL; END IF;
 IF p_action='insert' THEN
 INSERT INTO public.store_categories(store_id,parent_id,name,slug,sort_order,is_visible,logo_data) VALUES(sid,next_row.parent_id,next_row.name,next_row.slug,coalesce(next_row.sort_order,0),coalesce(next_row.is_visible,true),next_row.logo_data) RETURNING * INTO next_row;
 ELSE UPDATE public.store_categories SET parent_id=next_row.parent_id,name=next_row.name,slug=next_row.slug,sort_order=next_row.sort_order,is_visible=next_row.is_visible,logo_data=next_row.logo_data WHERE id=old_row.id AND store_id=sid RETURNING * INTO next_row; END IF;
 RETURN jsonb_build_array(to_jsonb(next_row));
END $$;

NOTIFY pgrst,'reload schema';
COMMIT;
