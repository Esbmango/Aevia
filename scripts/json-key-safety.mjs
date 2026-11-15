// Call only after JSON.parse succeeds. Track object key duplication without emitting any key/value.
export function duplicateJsonKeys(text){
 const stack=[];let duplicates=0;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){
   const start=i;for(i++;i<text.length;i++){if(text[i]==='\\'){i++;continue;}if(text[i]==='"')break;}
   const top=stack.at(-1);
   if(top?.kind==='object'&&top.expectKey){const key=JSON.parse(text.slice(start,i+1));if(top.keys.has(key))duplicates++;top.keys.add(key);top.expectKey=false;}
  }else if(c==='{')stack.push({kind:'object',expectKey:true,keys:new Set()});
  else if(c==='[')stack.push({kind:'array'});
  else if(c==='}'||c===']')stack.pop();
  else if(c===','&&stack.at(-1)?.kind==='object')stack.at(-1).expectKey=true;
 }
 return duplicates;
}
