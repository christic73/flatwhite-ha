import {el,moreInfo,connected,setText,type Hass} from './types';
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
  private hass?:Hass;

  constructor(source:Source){
    this.element.setAttribute('aria-label',word('Rooms','Räume'));
    for(const room of source.rooms||[]){
      const items:{kind:Kind;item:Item}[]=[
        ...(source.climate||[]).filter(i=>i.room===room.id).map(item=>({kind:'climate' as Kind,item})),
        ...(source.covers||[]).filter(i=>i.room===room.id).map(item=>({kind:'cover' as Kind,item})),
        ...(source.lights||[]).filter(i=>i.room===room.id).map(item=>({kind:'light' as Kind,item})),
      ];
      if(!items.length)continue;
      const block=el('div','hk-room');
      block.append(el('h3','',room.name));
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
      if(kind==='climate'){moreInfo(this.element,item.entity);return;}
      if(kind==='light'){await hass.callService('homeassistant','toggle',{entity_id:item.entity});return;}
      const s=hass.states[item.entity]?.state;
      const service=s==='opening'||s==='closing'?'stop_cover':s==='closed'?'open_cover':'close_cover';
      await hass.callService('cover',service,{entity_id:item.entity});
    }catch{/* the tile keeps showing the real state */}
  }

  set data(hass:Hass){
    this.hass=hass;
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
