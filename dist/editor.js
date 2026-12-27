export function completedWord(text, caret) {
  if(caret<1||caret>text.length)return null;
  const delimiter=/[\s.,!?;:)"\]”]/;
  const letter=/[a-z]/i;
  let end=caret;
  while(end>0&&delimiter.test(text[end-1])&&caret-end<=80)end--;
  if(end===caret||caret-end>80)return null;
  let start=end;
  while(start>0&&letter.test(text[start-1])&&end-start<=40)start--;
  if(start===end||end-start>40)return null;
  if(start>1&&(text[start-1]==="'"||text[start-1]==='’')&&letter.test(text[start-2])){
    start--;
    while(start>0&&letter.test(text[start-1])&&end-start<=40)start--;
  }
  if(start===end||end-start>40)return null;
  if (start>0 && /[\p{L}\p{N}_@#/\-.]/u.test(text[start-1])) return null;
  if (protectedToken(text,start,end)) return null;
  return {start,end,original:text.slice(start,end)};
}
export function applyChange(text, caret, range, replacement) {
  if (text.slice(range.start,range.end)!==range.original) return {text,caret,ok:false};
  const delta=replacement.length-range.original.length;
  return {
    text:text.slice(0,range.start)+replacement+text.slice(range.end),
    caret:caret>=range.end?caret+delta:caret,
    change:{start:range.start,end:range.start+replacement.length,original:range.original,replacement},ok:true
  };
}
export function undoChange(text, change, caret) {
  if (!change || text.slice(change.start,change.end)!==change.replacement) return {text,caret,ok:false};
  return applyChange(text,caret,{start:change.start,end:change.end,original:change.replacement},change.original);
}
export function protectedToken(text,start,end) {
  const limit=256;
  if(start<0||end>text.length||end<start||end-start>limit)return true;
  let first=start,last=end;
  while(first>0&&!/\s/.test(text[first-1])&&start-first<=limit)first--;
  while(last<text.length&&!/\s/.test(text[last])&&last-end<=limit)last++;
  if(start-first>limit||last-end>limit)return true;
  const left=text.slice(first,start);
  const right=text.slice(end,last);
  // The colon can arrive a keystroke before the rest of a web address.
  if(right.startsWith(':') && /^(?:https?|ftps?|mailto|tel|file|wss?)$/i.test(text.slice(start,end)))return true;
  if(right.startsWith('.') && /^www$/i.test(text.slice(start,end)))return true;
  const token=left+text.slice(start,end)+right;
  return /[@_/#\d]|[a-z]\.[a-z]/i.test(token) || /[\p{L}\p{N}]$/u.test(left) || /^[\p{L}\p{N}]/u.test(right);
}

export function textEdit(before,after) {
  let start=0;
  while(start<before.length && start<after.length && before[start]===after[start]) start++;
  let oldEnd=before.length,newEnd=after.length;
  while(oldEnd>start && newEnd>start && before[oldEnd-1]===after[newEnd-1]) {oldEnd--;newEnd--;}
  return {start,oldEnd,newEnd};
}

const letters = /^[a-z]*$/i;
const boundary = /[\s.,!?;:]/;

// An edit can replace one letter, replace a selected word, or backspace
// through its delimiter and then retype it. Keep only the edited word in memory.
export function trackWordEdit(active,before,after,edit,{sourceAt,canLearn,canStart}) {
  const {start,oldEnd,newEnd}=edit;
  if(start===oldEnd && start===newEnd) return {active};
  const inserted=after.slice(start,newEnd);
  let current=active;
  const touches=target=>start>=target.start && (oldEnd<=target.end ||
    start===target.end && oldEnd===start+1 && !inserted && boundary.test(before[start]||''));
  if(!current || !touches(current)) {
    let first=start,last=start;
    while(first>0 && letters.test(before[first-1]) && start-first<31)first--;
    while(last<before.length && letters.test(before[last]) && last-first<31)last++;
    const finished=boundary.test(before[last]||'');
    const revisedBeforeSpace=last===before.length && oldEnd>start;
    if(last-first<2 || last-first>30 || (!finished && !revisedBeforeSpace) || protectedToken(before,first,last))return {};
    current={start:first,end:last,from:sourceAt(first,last,before.slice(first,last))};
    if(!canStart(current.from) || !touches(current))return {};
  }

  if(!letters.test(inserted) && !(start===current.end && start===oldEnd && inserted.length===1 && boundary.test(inserted)))return {};
  const end=letters.test(inserted) && oldEnd<=current.end?current.end+newEnd-oldEnd:current.end;
  const to=after.slice(current.start,end);
  if(!letters.test(to) || to.length>30)return {};
  if(boundary.test(after[end]||'') && canLearn(current.from,to)) return {record:{from:current.from,to}};
  if(to===current.from && boundary.test(after[end]||''))return {};
  return {active:{...current,end}};
}
