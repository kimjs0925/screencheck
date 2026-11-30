export function canSignal(sender:{role:string;roomId:string;id:string},target:{role:string;roomId:string;id:string},approvedIds:Set<string>){
 return sender.roomId===target.roomId && sender.role!==target.role && approvedIds.has(sender.role==='student'?sender.id:target.id);
}
export function focusDuration(value:unknown){return Math.min(180,Math.max(15,Number(value)||60))*1000;}
