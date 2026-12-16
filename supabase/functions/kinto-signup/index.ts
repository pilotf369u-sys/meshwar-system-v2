// One-number trial, GitHub Pages and official KINTO site. JWT and the SIGNUP_ARMED switch stay mandatory.
import geo from './geo.json' with {type:'json'}
import {handle} from './service.mjs'
Deno.serve((req:Request)=>handle(req,geo,(key:string)=>key==='SIGNUP_ORIGINS'?'https://pilotf369u-sys.github.io,https://shopkinto.com':Deno.env.get(key),fetch))
