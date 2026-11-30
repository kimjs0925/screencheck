export type Member = {id:string; alias:string; approved:boolean; online:boolean; sharing:boolean; updatedAt:number; focus?:{id:string; expiresAt:number; ack:boolean}};
export type RoomView = {id:string; title:string; classLabel:string; code:string; expiresAt:number; members:Member[]};
