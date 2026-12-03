import {handler,json} from '../lib/http.mjs';

// Old invitation links are retired when the in-app connection is enabled.
export default handler(['POST'],()=>json({error:'This invitation has expired. Connect with your partner in FitTrack Settings.'},410));
