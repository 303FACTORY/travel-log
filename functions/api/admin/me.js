import {json} from '../../_lib/db.js';
export const onRequestGet=({data})=>json({user:data.user});
