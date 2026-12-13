import {el,moreInfo,connected,setText,type Hass} from './types';
import {hvacMode,tileMode,type ClimateControls} from './climate';
import {isGerman} from './i18n';

interface Item {entity:string;name:string;room:string;icon?:string}
type Kind = 'light' | 'cover' | 'climate';
interface Source {rooms?:{id:string;name:string}[];lights?:Item[];covers?:Item[];climate?:Item[]}
interface Tile {kind:Kind;item:Item;element:HTMLElement;icon?:HTMLElement;state:HTMLElement;temp?:HTMLElement}

const word=(en:string,de:string)=>isGerman()?de:en;
const num=(v:unknown)=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):undefined;
const fmt=(v:number)=>v.toLocaleString(isGerman()?'de-DE':undefined,{minimumFractionDigits:1,maximumFractionDigits:1});

/** The overview as the Home app lays it out: one block per room, with that room's thermostat, blinds and lights as tiles. */
export class HomeKitView {
  readonly element=el('section','homekit');
  private tiles:Tile[]=[];
  private dials:Dial[]=[];
  private hass?:Hass;

  constructor(source:Source,controls:ClimateControls,hidden:Set<string>){
    this.element.setAttribute('aria-label',word('Rooms','Räume'));
    for(const room of source.rooms||[]){
      const items:{kind:Kind;item:Item}[]=[
        
        ...(source.covers||[]).filter(i=>i.room===room.id).map(item=>({kind:'cover' as Kind,item})),
        ...(source.lights||[]).filter(i=>i.room===room.id).map(item=>({kind:'light' as Kind,item})),
      ];
      if(!items.length&&!(source.climate||[]).some(i=>i.room===room.id))continue;
      const block=el('div','hk-room');
      block.append(el('h3','',room.name));
      const list=(source.climate||[]).filter(i=>i.room===room.id);
      for(const item of list){const dial=new Dial(item,controls,this.element,hidden.has(item.entity));this.dials.push(dial);block.append(dial.element);}
      const grid=el('div','hk-grid');
      for(const {kind,item} of items)grid.append(this.tile(kind,item));
      block.append(grid);
      this.element.append(block);
    }
  }

  private tile(kind:Kind,item:Item){
    const element=el('button',`hk-tile ${kind}`) as HTMLButtonElement;
    element.type='button';
    const text=el('span','hk-text');
    const name=el('span','hk-name',kind==='climate'?'Thermostat':item.name);
    const state=el('span','hk-state');
    text.append(name,state);
    const tile:Tile={kind,item,element,state};
    if(kind==='climate'){
      tile.temp=el('span','hk-temp');
      element.append(tile.temp,text);
    }else{
      const holder=el('span','hk-ico');
      const icon=document.createElement('ha-icon');
      holder.append(icon);
      tile.icon=icon;
      element.append(holder,text);
    }
    let timer:ReturnType<typeof setTimeout>|undefined;
    let long=false;
    let sx=0,sy=0;
    const stop=()=>{if(timer){clearTimeout(timer);timer=undefined;}};
    element.addEventListener('pointerdown',e=>{long=false;sx=e.clientX;sy=e.clientY;stop();timer=setTimeout(()=>{timer=undefined;long=true;moreInfo(this.element,item.entity);},500);});
    element.addEventListener('pointermove',e=>{if(timer&&Math.hypot(e.clientX-sx,e.clientY-sy)>10)stop();});
    for(const type of ['pointerup','pointercancel','pointerleave'])element.addEventListener(type,stop);
    element.addEventListener('contextmenu',e=>e.preventDefault());
    element.addEventListener('click',()=>{if(long){long=false;return;}void this.tap(kind,item);});
    this.tiles.push(tile);
    return element;
  }

  private async tap(kind:Kind,item:Item){
    const hass=this.hass;
    if(!hass||!connected(hass))return;
    try{
      if(kind==='climate'||kind==='cover'){moreInfo(this.element,item.entity);return;}
      if(kind==='light'){await hass.callService('homeassistant','toggle',{entity_id:item.entity});return;}
      const s=hass.states[item.entity]?.state;
      const service=s==='opening'||s==='closing'?'stop_cover':s==='closed'?'open_cover':'close_cover';
      await hass.callService('cover',service,{entity_id:item.entity});
    }catch{/* the tile keeps showing the real state */}
  }

  set data(hass:Hass){
    this.hass=hass;
    for(const d of this.dials)d.update(hass);
    const ok=connected(hass);
    for(const t of this.tiles){
      const e=hass.states[t.item.entity];
      const s=e?.state;
      const gone=!ok||!e||s==='unavailable'||s==='unknown';
      let on=false;
      let text='';
      if(t.kind==='light'){
        on=!gone&&s==='on';
        const b=num(e?.attributes?.brightness);
        text=gone?word('Unavailable','Keine Antwort'):on?(b!==undefined?`${Math.round(b/255*100)} %`:word('On','An')):word('Off','Aus');
        t.icon?.setAttribute('icon',t.item.icon||'mdi:lightbulb');
      }else if(t.kind==='cover'){
        on=!gone&&s!=='closed';
        const pos=num(e?.attributes?.current_position);
        text=gone?word('Unavailable','Keine Antwort'):s==='opening'?word('Opening','Öffnet'):s==='closing'?word('Closing','Schließt'):s==='closed'?word('Closed','Geschlossen'):pos!==undefined&&pos<100?`${Math.round(pos)} %`:word('Open','Offen');
        t.icon?.setAttribute('icon',s==='closed'?'mdi:blinds':'mdi:blinds-open');
      }else{
        on=!gone&&s!=='off';
        const now=num(e?.attributes?.current_temperature);
        const target=num(e?.attributes?.temperature);
        if(t.temp)setText(t.temp,now!==undefined?`${fmt(now)}°`:'—');
        text=gone?word('Unavailable','Keine Antwort'):s==='off'?word('Off','Aus'):target!==undefined?`${fmt(target)}° ${word('set','eingestellt')}`:'';
        t.element.classList.toggle('heating',!gone&&e?.attributes?.hvac_action==='heating');
      }
      t.element.classList.toggle('on',on);
      t.element.classList.toggle('gone',gone);
      setText(t.state,text);
      t.element.setAttribute('aria-label',`${t.kind==='climate'?'Thermostat':t.item.name}, ${text}`);
    }
  }
}

const C=50,CY=56,R=34,A0=150,SWEEP=240;
const NS='http://www.w3.org/2000/svg';
const pt=(deg:number)=>{const r=deg*Math.PI/180;return [C+R*Math.cos(r),CY+R*Math.sin(r)];};
const arc=(a:number,b:number)=>{const [x1,y1]=pt(a),[x2,y2]=pt(b);return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${R} ${R} 0 ${b-a>180?1:0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;};
const shape=(tag:string,cls:string)=>{const n=document.createElementNS(NS,tag);n.setAttribute('class',cls);return n;};

/** A round thermostat: an arc from the lowest to the highest setting, the target in the middle, minus and plus below. */
class Dial {
  readonly element=el('div','hk-dial');
  private val=shape('path','val');
  private knob=shape('circle','knob');
  private cur=shape('circle','cur');
  private mode=el('span','hk-dial-mode');
  private target=el('span','hk-dial-target');
  private now=el('span','hk-dial-now');
  private minus=el('button','hk-dial-step minus','−') as HTMLButtonElement;
  private plus=el('button','hk-dial-step plus','+') as HTMLButtonElement;
  private power=el('button','hk-dial-power') as HTMLButtonElement;
  private field:'temperature'|'target_temp_low'='temperature';
  private modes:{mode:string;button:HTMLButtonElement}[]=[];

  constructor(private item:Item,private controls:ClimateControls,host:HTMLElement,hidden:boolean){
    const root=document.createElementNS(NS,'svg');
    root.setAttribute('viewBox','0 0 100 100');
    root.setAttribute('aria-hidden','true');
    const track=shape('path','trk');
    track.setAttribute('d',arc(A0,A0+SWEEP));
    this.knob.setAttribute('r','3.8');
    this.cur.setAttribute('r','1.6');
    root.append(track,this.val,this.cur,this.knob);
    const open=el('button','hk-dial-open') as HTMLButtonElement;
    open.type='button';
    open.setAttribute('aria-label',item.name);
    open.append(this.mode,this.target,this.now);
    open.addEventListener('click',()=>moreInfo(host,item.entity));
    for(const b of [this.minus,this.plus,this.power])b.type='button';
    this.minus.setAttribute('aria-label',`${item.name} ${word('lower','kälter')}`);
    this.plus.setAttribute('aria-label',`${item.name} ${word('raise','wärmer')}`);
    this.power.setAttribute('aria-label',`${item.name} ${word('on/off','an/aus')}`);
    const glyph=document.createElement('ha-icon');
    glyph.setAttribute('icon','mdi:power');
    this.power.append(glyph);
    this.minus.addEventListener('click',()=>controls.nudge(item.entity,this.field,-1));
    this.plus.addEventListener('click',()=>controls.nudge(item.entity,this.field,1));
    this.power.addEventListener('click',()=>controls.power(item.entity));
    this.element.classList.toggle('left-out',hidden);
    this.element.style.setProperty('background','var(--glass-strong, rgba(255,255,255,.7))','important');
    this.element.style.setProperty('background-image','none','important');
    this.element.style.setProperty('-webkit-backdrop-filter','blur(40px) saturate(160%)','important');
    this.element.style.setProperty('backdrop-filter','blur(40px) saturate(160%)','important');
    const group=el('div','hk-dial-modes');
    group.setAttribute('role','group');
    for(const [mode,label,glyph] of [['heat','Heat','mdi:fire'],['cool','Cool','mdi:snowflake'],['auto','Auto','mdi:thermostat-auto']]){
      const b=el('button','hk-dial-mbtn') as HTMLButtonElement;
      b.type='button';
      b.setAttribute('aria-label',`${item.name} ${label}`);
      const g=document.createElement('ha-icon');
      g.setAttribute('icon',glyph);
      b.append(g);
      b.addEventListener('click',()=>controls.mode(item.entity,mode));
      group.append(b);
      this.modes.push({mode,button:b});
    }
    this.element.append(root,group,open,this.minus,this.plus,this.power);
  }

  update(hass:Hass){
    const e=hass.states[this.item.entity];
    const s=e?.state;
    const gone=!connected(hass)||!e||s==='unavailable'||s==='unknown';
    const on=!gone&&s!=='off';
    const min=num(e?.attributes?.min_temp)??7;
    const max=num(e?.attributes?.max_temp)??35;
    const target=this.controls.target(this.item.entity) as unknown as {temperature?:number;target_temp_low?:number;target_temp_high?:number}|undefined;
    const temp=target?.temperature;
    const now=num(e?.attributes?.current_temperature);
    const place=(v:number)=>A0+SWEEP*Math.min(1,Math.max(0,(v-min)/(max-min)));
    this.field=temp!==undefined?'temperature':'target_temp_low';
    if(temp!==undefined&&!gone){
      const a=place(temp);
      const [x,y]=pt(a);
      this.val.setAttribute('d',a-A0>1?arc(A0,a):'');
      this.knob.setAttribute('cx',x.toFixed(2));
      this.knob.setAttribute('cy',y.toFixed(2));
      this.knob.setAttribute('visibility','visible');
    }else{
      this.val.setAttribute('d','');
      this.knob.setAttribute('visibility','hidden');
    }
    if(now!==undefined&&!gone){
      const [x,y]=pt(place(now));
      this.cur.setAttribute('cx',x.toFixed(2));
      this.cur.setAttribute('cy',y.toFixed(2));
      this.cur.setAttribute('visibility','visible');
    }else this.cur.setAttribute('visibility','hidden');
    const action=e?.attributes?.hvac_action;
    setText(this.mode,gone?word('Unavailable','Keine Antwort'):s==='off'?word('Off','Aus'):action==='heating'?word('Heating','Heizt'):action==='cooling'?word('Cooling','Kühlt'):action==='idle'?word('Idle','Bereit'):word('On','An'));
    setText(this.target,temp!==undefined?`${fmt(temp)}°`:target?.target_temp_low!==undefined&&target?.target_temp_high!==undefined?`${fmt(target.target_temp_low)}–${fmt(target.target_temp_high)}°`:'—');
    setText(this.now,now!==undefined?`${fmt(now)}° ${word('now','aktuell')}`:'');
    this.element.classList.toggle('heating',on&&action==='heating');
    this.element.classList.toggle('cooling',on&&action==='cooling');
    this.element.classList.toggle('gone',gone);
    for(const m of this.modes){
      m.button.hidden=!hvacMode(e,m.mode);
      const sel=on&&tileMode(s)===m.mode;
      m.button.classList.toggle('selected',sel);
      m.button.setAttribute('aria-pressed',String(sel));
      m.button.disabled=gone;
    }
    this.modes[0].button.parentElement!.hidden=this.modes.every(m=>m.button.hidden);
    this.minus.disabled=this.plus.disabled=!on;
    this.power.disabled=gone||!this.controls.powerAction(e as any);
  }
}
