const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const elements = new Map(), intervals = new Map(), documentEvents = {};
let nextInterval = 1, imageDraws = 0;
const ctx = new Proxy({ measureText: text => ({width:text.length * 38}), drawImage: () => imageDraws++,
  createLinearGradient: () => ({addColorStop(){}}), createRadialGradient: () => ({addColorStop(){}}) }, {
  get(target,key) { return key in target ? target[key] : () => {}; },
});
function element(id='') {
  const classes = new Set(id === 'home' ? ['screen','active'] : ['screen']);
  const el = { id, value:'', textContent:'', children:[], style:{setProperty(){}}, events:{},
    classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),toggle(k,v){v?classes.add(k):classes.delete(k)}},
    appendChild(child){this.children.push(child)}, append(...children){this.children.push(...children)},
    addEventListener(k,fn){this.events[k]=fn}, getContext:()=>ctx, toDataURL:()=> 'data:image/jpeg;base64,test',
    getBoundingClientRect:()=>({left:0,top:0,width:1181,height:1748}), setPointerCapture(){}, closest:()=>null, setAttribute(){}, focus(){}, click(){this.clicked=(this.clicked||0)+1}, width:535, height:690,
  };
  return el;
}
const screens = ['home','idle','frame','shoot','photos','pick','deco','result'].map(id=>{const el=element(id);elements.set(id,el);return el});
const document = { documentElement:element(), body:element(),
  fonts:{load:()=>Promise.resolve([])}, createElement:()=>element(),
  getElementById(id){if(!elements.has(id))elements.set(id,element(id));return elements.get(id)},
  querySelectorAll:selector=>selector === '.screen' ? screens : [],
  querySelector:()=>screens.find(s=>s.classList.contains('active')),
  addEventListener:(key,fn)=>documentEvents[key]=fn,
};
const sandbox = {document,window:{},console,Date,Math,Promise,localStorage:{getItem:()=>null},
  Image:class{constructor(){this.naturalWidth=1254;this.naturalHeight=1254}set src(value){this._src=value;queueMicrotask(()=>this.onload?.())}},
  setInterval(fn){const id=nextInterval++;intervals.set(id,fn);return id}, clearInterval:id=>intervals.delete(id), setTimeout,clearTimeout,
  AbortController:class{constructor(){this.signal={}}abort(){}}, URL:{createObjectURL:()=>'blob:test',revokeObjectURL(){}},
  posted:[], fetch:async(url,opts)=>{if(opts?.method==='POST')sandbox.posted.push(JSON.parse(opts.body));return {json:async()=>sandbox.reply}},
  reply:{ok:false,error:'test sandbox has no network'},
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root,'assets/characters/characters.js'),'utf8'),sandbox);
vm.runInContext(fs.readFileSync(path.join(root,'shared/booth-core.js'),'utf8'),sandbox);   // PC·휴대폰 공통 코드
const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
const script = html.slice(html.indexOf('<script>')+8,html.lastIndexOf('</script>'));
vm.runInContext(script,sandbox);
const run = code=>vm.runInContext(code,sandbox);
(async()=>{
  await run('assetsReady');
  assert.equal(run('characterImages.size'), 20);
  assert.equal(run('FONT_NAMES.length'), 13);
  assert.equal(run('STICKER_FONTS.length'), run('FONT_NAMES.length'), 'Font name list must match font list');
  await run('goDeco()');
  assert.equal(elements.get('decoTimer').textContent,'꾸미기 60초');
  run("addSticker(['i','jibbitz','입체 지비츠'])");
  assert.ok(imageDraws>0,'Image stickers must use canvas drawImage');
  run('stkRotate(15); stkScale(1.2)');
  assert.equal(run('stickers[0].size'),372);
  assert.ok(run('stickerHit(document.getElementById("stickerCanvas").getContext("2d"),stickers[0],stickers[0].x,stickers[0].y)'));
  run("addSticker(['t','모덕초 친구들','#315b78']); setStickerFont(STICKER_FONTS[3])");
  assert.equal(run('stickers[1].font'),run('STICKER_FONTS[3]'));
  const count = run('stickers.length');
  documentEvents.keydown({key:'Delete',target:{closest:()=>({})}});
  assert.equal(run('stickers.length'),count,'Typing must not trigger sticker deletion');
  const tick = intervals.get(run('decoTimer'));
  for(let i=0;i<60;i++)tick();
  assert.ok(elements.get('result').classList.contains('active'),'Timer must compose the result');
  assert.equal(run('decoTimer'),null);
  run("go('idle')");
  assert.ok(elements.get('home').classList.contains('active'),'Locked app must show the student home, not setup');
  await run('openSettings()');
  assert.ok(!elements.get('settings').classList.contains('open'),'Locked app must not open settings');
  documentEvents.keydown({key:'Escape',target:{closest:()=>null}});
  assert.ok(!elements.get('idle').classList.contains('active'),'Esc must not reach setup when locked');
  assert.equal(run("tryAdmin('0000')"),false); assert.ok(!run('isAdmin'));
  assert.equal(run("tryAdmin(DEFAULT_PIN)"),true); assert.ok(elements.get('idle').classList.contains('active'),'Correct PIN must open setup');
  assert.ok(run("document.getElementById('setupFont').children.length"), 13, 'Setup font list must be filled');
  run("document.getElementById('setupTitle').value='모덕초 졸업식'; document.getElementById('setupFooter').value='졸업을 축하해요'; document.getElementById('setupFont').value='9'; document.getElementById('setupDate').checked=false; document.getElementById('setupShots').value='6'; document.getElementById('setupFrame').value='grad'; document.getElementById('setupTheme').value='입학'; setupChanged()");
  assert.equal(run('S.title'),'모덕초 졸업식'); assert.equal(run('S.footer'),'졸업을 축하해요'); assert.equal(run('S.titleFont'),9);
  assert.equal(run('S.showDate'),false); assert.equal(run('S.shots'),6); assert.equal(run('S.frameId'),'grad'); assert.equal(run('S.decoTheme'),'입학');
  assert.ok(elements.get('idle').classList.contains('active'),'Changing setup must not start capture');
  await run('goFrame()');
  assert.ok(elements.get('deco').classList.contains('active'),'Fixed frame must skip the frame screen');
  assert.equal(run('selectedFrame.id'),'grad');
  assert.equal(run('STICKER_THEMES[decoTab].name'),'입학','Deco must open on the configured theme');
  run("go('idle'); document.getElementById('setupFrame').value=''; setupChanged()");
  await run('goFrame()');
  assert.ok(elements.get('frame').classList.contains('active'),'Student choice must show the frame screen');
  assert.ok(run('S.qrUrl'), 'QR/Drive URL must not be empty');
  // 찍어 둔 사진으로 꾸미기
  run("go('home'); startBooth(false, true)");
  assert.ok(elements.get('photos').classList.contains('active'),'Upload button must open the photo screen');
  assert.equal(elements.get('photoFiles').clicked,1,'Upload button must open the file picker');
  assert.equal(elements.get('photosNext').disabled,true);
  await run("addPhotos(['a','b'])");
  assert.equal(run('loaded.length'),2); assert.equal(elements.get('photosNext').disabled,false);
  run('photosDone()'); await run('fontReady');
  await new Promise(r=>setTimeout(r));
  assert.equal(run("picked.join()"),'0,1,0,1','Fewer than 4 photos must repeat to fill every cell');
  assert.ok(elements.get('frame').classList.contains('active'));
  run('retake()');
  assert.ok(elements.get('photos').classList.contains('active'),'Retake must return to the photo screen in upload mode'); assert.equal(run('loaded.length'),2);
  await run("addPhotos(['c','d','e'])");
  assert.equal(run('loaded.length'),4,'At most 4 photos');
  // 이름으로 저장
  assert.equal(run("cleanName('  3학년 2반 홍길동!! ')"),'3학년_2반_홍길동');
  assert.equal(run("cleanName('<b>/..ㅋㅋ')"),'b');
  assert.equal(run("cleanName('   ')"),'');
  run('photosDone(); compose()');
  await run('submitPhoto(2)');
  assert.equal(sandbox.posted.length,0,'Must not submit without a name');
  assert.equal(elements.get('copyAsk').hidden,false);
  sandbox.reply={ok:true,number:null,name:'1228_홍길동_2장.jpg'};
  run("document.getElementById('photoNameInput').value='홍길동'");
  await run('submitPhoto(2)');
  assert.match(sandbox.posted[0].name,/^\d{4}_홍길동_2장$/);
  assert.equal(sandbox.posted[0].submit,undefined,'submit:true would make the server use numbers instead of the name');
  assert.equal(elements.get('numberBox').hidden,false); assert.equal(elements.get('photoName').textContent,'홍길동');
  for(const file of fs.readdirSync(path.join(root,'assets/fonts')).filter(f=>f.endsWith('.ttf'))) {
    assert.equal(fs.readFileSync(path.join(root,'assets/fonts',file)).readUInt32BE(0),65536,'Valid TrueType signature');
  }
  console.log('PASS: asset loading, character drawing, rotation/size/hit testing, Korean font selection, typing guard, 60-second completion, event setup (title font, fixed frame, sticker theme), admin lock, photo upload, save by name, font file signatures.');
  console.log('Scope: JavaScript integration with simulated DOM/canvas; not a real browser visual or printer test.');
})().catch(error=>{console.error(error);process.exitCode=1});
