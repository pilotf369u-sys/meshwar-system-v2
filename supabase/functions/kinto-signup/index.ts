// Closed staging. Require JWT until separately approved for anonymous registration.
import geo from './geo.json' with {type:'json'}
import {handle} from './service.mjs'
Deno.serve((req:Request)=>handle(req,geo,(key:string)=>Deno.env.get(key),fetch))
