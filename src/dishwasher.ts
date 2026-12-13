import { el, icon, connected, emitError, setChildren, setText, type Hass, type Entity } from './types';
import css from './dishwasher.css' with { type: 'text' };
import glass from './glass.css' with { type: 'text' };
import { photo as photoUrl, bindPhoto } from './photos';

/**
 * Dishwasher card for Home Connect (Bosch / Siemens / Neff) dishwashers:
 * live progress ring, finish time, door, programs, options, start and stop.
 * Works with the classic entity names (sensor.<prefix>_operation_state) and with the
 * BSH-style names (sensor.<prefix>_bsh_common_status_operationstate).
 */
export interface DishwasherConfig {
  type?: string;
  /** Entity prefix: "dishwasher" for sensor.dishwasher_operation_state etc. */
  prefix: string;
  name?: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const last = (s: string) => s.split('.').pop() ?? s;
const stateKey = (s?: string) => norm(last(s ?? ''));

const PROGRAMS: Record<string, string> = {
  intensiv70: 'Intensive 70°', auto1: 'Auto 35-45°', auto2: 'Auto', auto3: 'Auto 65-75°', eco50: 'Eco 50°', prerinse: 'Pre-rinse',
  quick65: 'Quick 65°', quick45: 'Quick 45°', kurz60: 'Short 60°', machinecare: 'Machine care', glas40: 'Glass 40°', nightwash: 'Silence',
};
const OPTIONS: [string, string, string][] = [
  ['extra_dry', 'Extra dry', 'mdi:weather-sunny'],
  ['vario_speed', 'Speed+', 'mdi:fast-forward'],
  ['intensive_zone', 'Intensive zone', 'mdi:arrow-collapse-down'],
  ['hygiene', 'Hygiene+', 'mdi:shield-check-outline'],
  ['silence_on_demand', 'Silence', 'mdi:volume-off'],
];
const STATE: Record<string, string> = {
  inactive: 'Off', ready: 'Ready', delayedstart: 'Delayed start', run: 'Washing', pause: 'Paused',
  actionrequired: 'Needs attention', finished: 'Finished', error: 'Error', aborting: 'Stopping',
};
/** Alternative entity suffixes, keyed by `domain.suffix`; the classic name is always tried first. */
const ALIASES: Record<string, string[]> = {
  'sensor.operation_state': ['bsh_common_status_operationstate'],
  'sensor.program_progress': ['bsh_common_option_programprogress'],
  'sensor.remaining_time': ['bsh_common_option_remainingprogramtime'],
  'binary_sensor.door': ['bsh_common_status_doorstate'],
  'binary_sensor.remote_start': ['bsh_common_status_remotecontrolstartallowed'],
  'select.selected_program': ['programs'],
  'button.stop_program': ['stop'],
  'button.start': ['start_pause'],
  'switch.extra_dry': ['dishcare_dishwasher_option_extradry'],
  'switch.vario_speed': ['dishcare_dishwasher_option_variospeedplus'],
  'switch.intensive_zone': ['dishcare_dishwasher_option_intensivzone'],
  'switch.hygiene': ['dishcare_dishwasher_option_hygieneplus'],
  'switch.silence_on_demand': ['dishcare_dishwasher_option_silenceondemand'],
};
const CONFIRM_MS = 4000;

export function programName(option: string) {
  const raw = last(option.replace(/^.*_program_/, ''));
  const hit = PROGRAMS[norm(raw)];
  if (hit) return hit;
  return raw.replace(/_/g, ' ').replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
}

export class FlatwhiteDishwasherCard extends HTMLElement {
  private root = this.attachShadow({ mode: 'open' });
  private config: DishwasherConfig = { prefix: '' };
  private data?: Hass;
  private nodes: Record<string, HTMLElement> = {};
  private optionButtons: { key: string; button: HTMLButtonElement }[] = [];
  private busy = false;
  private confirmStop = 0;
  private confirmTimer?: ReturnType<typeof setTimeout>;

  static get observedAttributes() { return ['appearance']; }
  attributeChangedCallback() { this.applyAppearance(); }

  setConfig(config: DishwasherConfig) {
    if (!config.prefix) throw new Error('Set the dishwasher entity prefix, e.g. "dishwasher".');
    this.config = { ...config };
    this.build();
    this.update();
  }
  set hass(value: Hass) { this.data = value; this.update(); }
  get hass() { return this.data as Hass; }
  connectedCallback() { this.build(); this.update(); }
  disconnectedCallback() { if (this.confirmTimer) clearTimeout(this.confirmTimer); }
  getCardSize() { return 5; }
  getGridOptions() { return { columns: 12, rows: 4, min_columns: 6, min_rows: 3 }; }

  private eid(domain: string, suffix: string) {
    const candidates = [suffix, ...(ALIASES[`${domain}.${suffix}`] ?? [])].map((s) => `${domain}.${this.config.prefix}_${s}`);
    return candidates.find((id) => this.data?.states[id]) ?? candidates[0];
  }
  private e(domain: string, suffix: string): Entity | undefined { return this.data?.states[this.eid(domain, suffix)]; }

  private doorState(): string | undefined {
    const s = this.e('sensor', 'door')?.state;
    if (s) return s;
    const b = this.e('binary_sensor', 'door')?.state;
    return b === 'on' ? 'open' : b === 'off' ? 'closed' : undefined;
  }

  private finishTime(): Date {
    const direct = this.e('sensor', 'program_finish_time')?.state;
    if (direct) {
      const d = new Date(direct);
      if (!Number.isNaN(d.getTime())) return d;
    }
    const rem = this.e('sensor', 'remaining_time');
    const raw = rem?.state ?? '';
    if (/^\d+(\.\d+)?$/.test(raw)) {
      const unit = String(rem?.attributes.unit_of_measurement ?? 's');
      const factor = unit === 'min' ? 60000 : unit === 'h' ? 3600000 : 1000;
      return new Date(Date.now() + Number(raw) * factor);
    }
    return new Date(raw);
  }

  private applyAppearance() {
    const card = this.nodes.card;
    if (!card) return;
    const dark = this.getAttribute('appearance') === 'dark';
    card.classList.toggle('dark', dark);
    card.classList.toggle('light', !dark);
  }

  private build() {
    if (this.nodes.card || !this.config.prefix) return;
    const style = el('style');
    style.textContent = css + glass;
    const card = el('article', 'dishwasher light');
    this.nodes.card = card;

    const head = el('header');
    const ring = el('div', 'ring');
    ring.setAttribute('role', 'img');
    this.nodes.ring = ring;
    const ringIcon = el('span', 'ring-icon');
    ringIcon.append(icon('mdi:dishwasher'));
    this.nodes.percent = el('span', 'ring-percent');
    ring.append(ringIcon, this.nodes.percent);
    const titles = el('div', 'titles');
    this.nodes.name = el('h2');
    this.nodes.status = el('p', 'status');
    this.nodes.detail = el('p', 'detail');
    this.nodes.salt = el('p', 'supply-warning');
    this.nodes.rinseAid = el('p', 'supply-warning');
    this.nodes.salt.hidden = this.nodes.rinseAid.hidden = true;
    titles.append(this.nodes.name, this.nodes.status, this.nodes.detail, this.nodes.salt, this.nodes.rinseAid);
    this.nodes.door = el('span', 'chip');
    const product = el('img', 'product');
    const glyph = el('span', 'product-fallback');
    glyph.append(icon('mdi:dishwasher'));
    bindPhoto(product, photoUrl('dishwasher.webp'), glyph);
    product.alt = '';
    head.append(ring, titles, this.nodes.door);
    const stage = el('div', 'stage');
    stage.append(product, glyph);

    this.nodes.programs = el('div', 'programs');
    this.nodes.programs.setAttribute('role', 'radiogroup');
    this.nodes.programs.setAttribute('aria-label', 'Program');

    const options = el('div', 'options');
    for (const [key, label, glyph] of OPTIONS) {
      const b = el('button', 'option');
      b.type = 'button';
      b.append(icon(glyph), el('span', '', label));
      b.addEventListener('click', () => {
        const on = this.e('switch', key)?.state === 'on';
        void this.call('switch', on ? 'turn_off' : 'turn_on', { entity_id: this.eid('switch', key) });
      });
      this.optionButtons.push({ key, button: b });
      options.append(b);
    }
    this.nodes.options = options;

    const actions = el('div', 'actions');
    this.nodes.start = el('button', 'primary');
    (this.nodes.start as HTMLButtonElement).type = 'button';
    this.nodes.start.addEventListener('click', () => void this.start());
    this.nodes.stop = el('button', 'secondary');
    (this.nodes.stop as HTMLButtonElement).type = 'button';
    this.nodes.stop.addEventListener('click', () => void this.stop());
    actions.append(this.nodes.start, this.nodes.stop);

    this.nodes.error = el('p', 'error');
    this.nodes.error.setAttribute('role', 'alert');
    this.nodes.error.hidden = true;

    card.append(head, stage, this.nodes.programs, options, actions, this.nodes.error);
    this.root.replaceChildren(style, card);
    this.applyAppearance();
  }

  private async call(domain: string, service: string, data: Record<string, unknown>) {
    if (this.busy || !this.data) return;
    this.busy = true;
    this.setError('');
    this.update();
    try {
      await this.data.callService(domain, service, data);
    } catch (err) {
      const message = `The dishwasher didn't respond: ${(err as Error)?.message || 'try again'}`;
      this.setError(message);
      emitError(this, message);
    } finally {
      this.busy = false;
      this.update();
    }
  }

  private selected() { return this.e('select', 'selected_program')?.state ?? ''; }

  private start() {
    const program = this.selected();
    if (!program || program === 'unknown' || program === 'unavailable') { this.setError('Pick a program first.'); return; }
    if (this.data?.states[this.eid('button', 'start')]) {
      return this.call('button', 'press', { entity_id: this.eid('button', 'start') });
    }
    return this.call('select', 'select_option', { entity_id: this.eid('select', 'active_program'), option: program });
  }

  private stop() {
    if (Date.now() - this.confirmStop > CONFIRM_MS) {
      this.confirmStop = Date.now();
      if (this.confirmTimer) clearTimeout(this.confirmTimer);
      this.confirmTimer = setTimeout(() => { this.confirmStop = 0; this.update(); }, CONFIRM_MS);
      this.update();
      return;
    }
    this.confirmStop = 0;
    return this.call('button', 'press', { entity_id: this.eid('button', 'stop_program') });
  }

  private setError(message: string) {
    if (!this.nodes.error) return;
    setText(this.nodes.error, message);
    this.nodes.error.hidden = !message;
  }

  private update() {
    if (!this.nodes.card || !this.data) return;
    const n = this.nodes;
    const live = connected(this.data);
    const op = stateKey(this.e('sensor', 'operation_state')?.state) || 'unavailable';
    const running = op === 'run' || op === 'pause' || op === 'delayedstart' || op === 'aborting';
    const progressRaw = Number(this.e('sensor', 'program_progress')?.state);
    const progress = Number.isFinite(progressRaw) ? Math.max(0, Math.min(100, progressRaw)) : running ? 0 : op === 'finished' ? 100 : NaN;
    const finish = this.finishTime();
    const door = this.doorState();
    const remote = this.e('binary_sensor', 'remote_start')?.state === 'on';
    const activeState = this.e('select', 'active_program')?.state ?? this.e('sensor', 'active_program')?.state;
    const active = activeState && activeState !== 'unknown' && activeState !== 'unavailable' && activeState !== 'none' ? activeState : undefined;

    setText(n.name, this.config.name || 'Dishwasher');
    n.card.dataset.state = op;
    setText(n.status, [STATE[op] ?? (op === 'unavailable' ? 'Unavailable' : op),
      running && active ? programName(active) : ''].filter(Boolean).join(' · '));

    let detail = '';
    if (running && !Number.isNaN(finish.getTime())) {
      const mins = Math.max(0, Math.round((finish.getTime() - Date.now()) / 60000));
      const at = new Intl.DateTimeFormat(this.data.locale?.language || navigator.language, { hour: '2-digit', minute: '2-digit' }).format(finish);
      detail = `${mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins} min`} left · done at ${at}`;
    } else if (op === 'finished') detail = 'Ready to unload';
    else if (!running && !remote && op !== 'unavailable') detail = 'Turn on Remote Start on the dishwasher to start it from here';
    setText(n.detail, detail);
    n.detail.hidden = !detail;

    // Home Connect reports refill warnings as enum event sensors (present / confirmed / off).
    for (const [node, suffixes, label] of [
      [n.salt, ['salt_nearly_empty', 'salt_lack', 'program_blocked_salt_lack'], 'Salt'],
      [n.rinseAid, ['rinse_aid_nearly_empty', 'rinse_aid_lack'], 'Rinse aid'],
    ] as const) {
      // Only an active warning is shown. Home Connect marks every entity unavailable whenever the
      // dishwasher drops off Wi-Fi, which many do when switched off, so "unavailable" isn't news.
      const warn = suffixes.some(suffix => ['present', 'confirmed'].includes(this.e('sensor', suffix)?.state ?? ''));
      const message = warn ? `${label} needs refilling` : '';
      setText(node, message);
      node.hidden = !message;
    }

    const pct = Number.isNaN(progress) ? 0 : progress;
    n.ring.style.setProperty('--p', String(pct));
    n.ring.classList.toggle('show-percent', running && !Number.isNaN(progress));
    n.ring.hidden = !running && op !== 'finished';
    setText(n.percent, `${Math.round(pct)}%`);
    n.ring.setAttribute('aria-label', running ? `${Math.round(pct)}% done` : STATE[op] ?? op);

    setText(n.door, door === 'open' ? 'Door open' : door === 'locked' ? 'Locked' : door === 'closed' ? 'Door closed' : '');
    n.door.hidden = !n.door.textContent;
    n.door.classList.toggle('warn', door === 'open');

    // Programs: chips that change the selected program (only while idle).
    const sel = this.e('select', 'selected_program');
    const programs: string[] = sel?.attributes.options ?? [];
    const sig = programs.join('|');
    if (n.programs.dataset.sig !== sig) {
      n.programs.dataset.sig = sig;
      n.programs.replaceChildren(...programs.map((p) => {
        const b = el('button', 'program', programName(p));
        b.type = 'button';
        b.dataset.option = p;
        b.setAttribute('role', 'radio');
        b.addEventListener('click', () => void this.call('select', 'select_option', { entity_id: this.eid('select', 'selected_program'), option: p }));
        return b;
      }));
    }
    const current = running && active ? active : sel?.state;
    for (const b of n.programs.querySelectorAll<HTMLButtonElement>('.program')) {
      const on = !!current && (b.dataset.option === current || norm(last(b.dataset.option ?? '')) === norm(last(current)));
      b.classList.toggle('selected', on);
      b.setAttribute('aria-checked', String(on));
      b.disabled = running || this.busy || !live;
    }
    n.programs.hidden = !programs.length;

    for (const { key, button } of this.optionButtons) {
      const s = this.e('switch', key);
      button.hidden = !s;
      const on = s?.state === 'on';
      button.classList.toggle('selected', on);
      button.setAttribute('aria-pressed', String(on));
      button.disabled = running || this.busy || !live || !s || s.state === 'unavailable';
    }

    const startBtn = n.start as HTMLButtonElement;
    const startLabel = running ? (op === 'pause' ? 'Paused' : 'Running') : 'Start';
    setChildren(startBtn, startLabel, () => [icon(running ? 'mdi:progress-clock' : 'mdi:play'), el('span', '', startLabel)]);
    startBtn.disabled = running || this.busy || !live || !remote || door === 'open' || op === 'unavailable';

    const confirming = Date.now() - this.confirmStop < CONFIRM_MS;
    const stopBtn = n.stop as HTMLButtonElement;
    const stopLabel = confirming ? 'Tap to stop' : 'Stop';
    setChildren(stopBtn, stopLabel, () => [icon('mdi:stop'), el('span', '', stopLabel)]);
    stopBtn.classList.toggle('confirm', confirming);
    stopBtn.disabled = !running || this.busy || !live;
  }
}
