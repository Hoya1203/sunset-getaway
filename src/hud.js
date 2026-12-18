// In-game HUD (DOM + tiny canvases). Keeps text updates cheap by diffing values.

import { fmtMoney, fmtTime, clamp } from './config.js';
import { missionTarget, missionObjective } from './missions.js';
import { drawMinimap } from './render.js';
import { STATION } from './radio.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor() {
    this.el = {
      hud: $('hud'), cash: $('cash'), rankName: $('rankName'), repFill: $('repFill'), stars: $('stars'),
      radioLine: $('radioLine'), radioTicker: $('radioTicker'), muteBtn: $('muteBtn'), pauseBtn: $('pauseBtn'),
      missionCard: $('missionCard'), timerFill: $('timerFill'), mcDist: $('mcDist'), mcTime: $('mcTime'),
      speedNum: $('speedNum'), speedo: $('speedo'), nitroFill: $('nitroFill'), hpFill: $('hpFill'),
      minimap: $('minimap'), prompt: $('prompt'), toast: $('toast'),
    };
    this.sctx = this.el.speedo.getContext('2d');
    this.mctx = this.el.minimap.getContext('2d');
    this.last = {};
    this._cardKey = '';
    this.banner = { text: '', sub: '', until: 0 };
  }

  setVisible(v) { this.el.hud.classList.toggle('hidden', !v); }

  radio(line, duration = 7) {
    this.el.radioLine.textContent = line;
    this.el.radioTicker.classList.remove('pulse');
    void this.el.radioTicker.offsetWidth;
    this.el.radioTicker.classList.add('pulse');
    this.radioUntil = performance.now() + duration * 1000;
  }

  setRadioText(line) { this.el.radioLine.textContent = line; }

  toast(text) {
    const t = this.el.toast;
    t.textContent = text;
    t.classList.remove('hidden');
    t.classList.remove('show');
    void t.offsetWidth;
    t.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => t.classList.add('hidden'), 2400);
  }

  prompt(text) {
    if (this.last.prompt === (text || '')) return;
    this.last.prompt = text || '';
    if (text) { this.el.prompt.innerHTML = text; this.el.prompt.classList.remove('hidden'); }
    else this.el.prompt.classList.add('hidden');
  }

  _set(key, el, value, prop = 'textContent') {
    if (this.last[key] === value) return;
    this.last[key] = value;
    el[prop] = value;
  }

  update(gw) {
    const { save, player, mission, offer, heat, rank, nextRankInfo } = gw;
    const el = this.el;

    this._set('cash', el.cash, fmtMoney(save.cash));
    this._set('rankName', el.rankName, rank.name);
    const repPct = nextRankInfo ? clamp((save.rep - rank.rep) / (nextRankInfo.rep - rank.rep), 0, 1) * 100 : 100;
    this._set('repPct', el.repFill, repPct.toFixed(0) + '%', 'width');

    // wanted stars
    const starKey = heat.toFixed(2);
    if (this.last.starKey !== starKey) {
      this.last.starKey = starKey;
      let html = '';
      for (let i = 0; i < 5; i++) {
        const fill = clamp(heat - i, 0, 1);
        html += `<span class="star${fill >= 1 ? ' on' : fill > 0 ? ' half' : ''}" style="--fill:${Math.round(fill * 100)}%">★</span>`;
      }
      el.stars.innerHTML = html;
    }

    // mission / offer card
    let key, html;
    const card = el.missionCard;
    if (mission) {
      const obj = missionObjective(mission);
      key = 'm' + mission.id + '|' + obj;
      html = `<div class="mc-head"><span class="mc-tag">ACTIVE · ${escapeHtml(mission.title)}</span><span class="mc-pay">${fmtMoney(mission.payoutNow)}</span></div>
        <div class="mc-obj">${escapeHtml(obj)}</div>
        <div class="mc-timer"><div id="timerFill"></div></div>
        <div class="mc-foot"><span id="mcDist">—</span><span id="mcTime">${fmtTime(mission.timeLeft)}</span></div>`;
      if (this._cardKey !== key) {
        this._cardKey = key;
        card.innerHTML = html;
        card.classList.remove('flash');
        void card.offsetWidth;
        card.classList.add('flash');
      }
      // live bits
      const tf = document.getElementById('timerFill');
      if (tf) {
        const pct = clamp(mission.timeLeft / mission.totalTime, 0, 1) * 100;
        tf.style.width = pct.toFixed(1) + '%';
        tf.classList.toggle('low', pct < 28);
      }
      const tg = missionTarget(mission);
      if (tg) {
        const d = Math.hypot(player.x - tg.x, player.y - tg.y);
        const dEl = document.getElementById('mcDist');
        if (dEl) dEl.textContent = Math.max(0, Math.round(d / 8)) + ' m away';
      }
      const tEl = document.getElementById('mcTime');
      if (tEl) tEl.textContent = fmtTime(mission.timeLeft);
      card.classList.toggle('danger', mission.timeLeft < mission.totalTime * 0.25);
    } else if (offer) {
      key = 'o' + offer.id;
      html = `<div class="mc-head"><span class="mc-tag">FIXER · NEW JOB</span><span class="mc-pay">${fmtMoney(offer.payout)}</span></div>
        <div class="mc-title">${escapeHtml(offer.title)}</div>
        <div class="mc-brief">${escapeHtml(offer.brief)}</div>
        <div class="mc-foot"><span>${offer.type === 'sprint' ? offer.checkpoints.length + ' checkpoints' : offer.distance > 0 ? Math.round(offer.distance / 8) + ' m route' : ''}</span><span>limit ${fmtTime(offer.timeLimit)}</span></div>`;
      if (this._cardKey !== key) { this._cardKey = key; card.innerHTML = html; card.classList.remove('danger'); }
    } else {
      key = 'none';
      if (this._cardKey !== key) {
        this._cardKey = key;
        card.innerHTML = `<div class="mc-head"><span class="mc-tag">RADIO SILENCE</span></div><div class="mc-brief">The Fixer is dialing…</div>`;
        card.classList.remove('danger');
      }
    }

    // speed + bars
    const kmh = Math.round(Math.hypot(player.vx, player.vy) / 2);
    this._set('kmh', el.speedNum, String(kmh));
    const nitroPct = clamp(player.nitro / player.spec.nitroMax, 0, 1) * 100;
    this._set('nitroPct', el.nitroFill, nitroPct.toFixed(0) + '%', 'width');
    const hpPct = clamp(player.hp / player.spec.maxHp, 0, 1) * 100;
    this._set('hpPct', el.hpFill, hpPct.toFixed(0) + '%', 'width');
    el.hpFill.classList.toggle('low', hpPct < 30);

    // speedometer
    this._drawSpeedo(kmh, player.boost > 0, nitroPct);

    // minimap
    drawMinimap(this.mctx, el.minimap.width, gw);
  }

  _drawSpeedo(kmh, boost, nitroPct) {
    const g = this.sctx, S = this.el.speedo.width, c = S / 2, R = S * 0.42;
    g.clearRect(0, 0, S, S);
    g.save();
    g.translate(c, c);
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    g.lineWidth = S * 0.075; g.lineCap = 'round';
    g.strokeStyle = 'rgba(255,255,255,0.14)';
    g.beginPath(); g.arc(0, 0, R, a0, a1); g.stroke();
    const frac = clamp(kmh / 260, 0, 1);
    const grd = g.createLinearGradient(-R, 0, R, 0);
    grd.addColorStop(0, '#23d5c4'); grd.addColorStop(0.6, '#ffd166'); grd.addColorStop(1, '#ff5d8f');
    g.strokeStyle = grd;
    g.shadowColor = boost ? '#5ee7ff' : '#ffd166'; g.shadowBlur = 10;
    g.beginPath(); g.arc(0, 0, R, a0, a0 + (a1 - a0) * frac); g.stroke();
    g.shadowBlur = 0;
    // ticks
    for (let k = 0; k <= 10; k++) {
      const a = a0 + (a1 - a0) * (k / 10);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(Math.cos(a) * (R - 12), Math.sin(a) * (R - 12)); g.lineTo(Math.cos(a) * (R - 4), Math.sin(a) * (R - 4)); g.stroke();
    }
    // needle
    const na = a0 + (a1 - a0) * frac;
    g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.globalAlpha = 0.85;
    g.beginPath(); g.moveTo(Math.cos(na) * 14, Math.sin(na) * 14); g.lineTo(Math.cos(na) * (R - 10), Math.sin(na) * (R - 10)); g.stroke();
    g.globalAlpha = 1;
    g.fillStyle = '#ffd166'; g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill();
    g.restore();
  }
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
