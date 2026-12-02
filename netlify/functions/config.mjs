import {handler,json,need} from '../lib/http.mjs';
export default handler(['GET'],()=>json({url:need('SUPABASE_URL').replace(/\/$/,''),key:need('SUPABASE_PUBLISHABLE_KEY'),vapid:process.env.VAPID_PUBLIC_KEY??''}));
