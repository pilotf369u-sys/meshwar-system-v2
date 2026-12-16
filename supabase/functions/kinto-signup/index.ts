// Trial only. Keep gateway JWT verification enabled. Ignore web origins entirely.
import geo from './geo.json' with {type:'json'}
import {handle} from './service.mjs'
Deno.serve((req:Request)=>handle(req,geo,(key:string)=>key==='SIGNUP_ORIGINS'?'http://localhost:8765':Deno.env.get(key),fetch))
