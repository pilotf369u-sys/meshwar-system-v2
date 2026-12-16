"""Run from repo root with Debian iso-codes installed. Generated lists remain editable."""
import json,gettext,pathlib
def iso(n):
    return json.load(open('/usr/share/iso-codes/json/iso_'+n+'.json'))[n]
tr=gettext.translation('iso_3166-1','/usr/share/locale',['ar']).gettext
names={x['alpha_2']:tr(x['name']) for x in iso('3166-1')}
names.update(IQ='العراق',TR='تركيا',SY='سوريا',AE='الإمارات',SA='السعودية',EG='مصر',JO='الأردن')
regions={k:[] for k in names}
for x in iso('3166-2'):
    k=x['code'][:2]
    if k in regions and 'parent' not in x: regions[k].append(x['name'])
regions['IQ']='بغداد البصرة نينوى أربيل كركوك دهوك السليمانية حلبجة الأنبار ديالى بابل كربلاء النجف واسط ميسان المثنى القادسية'.split()+['ذي قار','صلاح الدين']
for k in regions: regions[k]=sorted(set(regions[k]))
pathlib.Path('js/signup-geo.json').write_text(json.dumps({k:[names[k],regions[k]] for k in names},ensure_ascii=False,separators=(',',':')))
pathlib.Path('supabase/functions/kinto-signup/geo.json').write_bytes(pathlib.Path('js/signup-geo.json').read_bytes())
