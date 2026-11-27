/* Offline page behaviour, served same-origin because the Worker CSP (script-src 'self') blocks inline scripts.
   Reads device-local display preferences only (theme, interface language); no account data, no network. */
(function(){
  var root=document.documentElement;
  try{var p=JSON.parse(localStorage.getItem('aevia-appearance')||'null');if(p&&(p.theme==='light'||p.theme==='dark'))root.dataset.theme=p.theme}catch{}
  var lang='zh-CN';
  try{
    var s=localStorage.getItem('aetiva-locale');
    if(s==='en'||s==='zh-CN')lang=s;
    else{var n=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||''];
      for(var i=0;i<n.length;i++){var t=String(n[i]).toLowerCase();if(t==='zh'||t.indexOf('zh-')===0){lang='zh-CN';break}if(t==='en'||t.indexOf('en-')===0){lang='en';break}}}
  }catch{}
  if(lang==='en'){root.lang='en';document.title='AETIVA · Offline'}
  document.addEventListener('DOMContentLoaded',function(){
    if(lang==='en')document.querySelectorAll('[data-en]').forEach(function(e){e.textContent=e.getAttribute('data-en')});
    var b=document.getElementById('reconnect');if(b)b.addEventListener('click',function(){location.reload()});
  });
})();
