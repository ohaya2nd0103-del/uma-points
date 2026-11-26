import { TYPES, selectionText, sum } from './core.js';

export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pageCount = ticket => Math.max(1, Math.ceil(ticket.lines.length / 30));

function ticketSerial(ticket, page = 0) {
  const seed = `${ticket.id || '0'}:${page}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const a = String(hash % 10000).padStart(4, '0');
  const b = String(((hash >>> 8) ^ 0x5a3c) % 10000).padStart(4, '0');
  const c = String(((hash >>> 16) ^ 0x2f91) % 10000).padStart(4, '0');
  return `${a}-${b}-${c}`;
}

function barcodePattern(serial) {
  const bits = [];
  for (let i = 0; i < serial.length; i++) {
    const code = serial.charCodeAt(i);
    bits.push((code % 3) + 1, ((code >> 2) % 2) + 1, ((code >> 4) % 3) + 1, 1);
  }
  return bits;
}

function ticketDateMeta(race) {
  const origin = race.calendarOrigin
    ? ` · ${race.calendarOrigin.month}月${race.calendarOrigin.week}週`
    : race.gameOrigin
      ? ` · 参考 ${race.gameOrigin.month}月${race.gameOrigin.week}週`
      : '';
  return `${race.date}${origin}`;
}

export function paperHTML(ticket, page = 0) {
  const h = escapeHTML;
  const race = ticket.races[0];
  const rows = ticket.lines.slice(page * 30, page * 30 + 30);
  const kindName = TYPES[ticket.kind].name;
  const totalStake = sum(ticket.lines.map(l => l.stake));
  const serial = ticketSerial(ticket, page);
  const bars = barcodePattern(serial);
  const barcodeSpans = bars.map((w, idx) =>
    idx % 2 === 0 ? `<i style="width:${w}px"></i>` : `<em style="width:${w}px"></em>`
  ).join('');

  if (ticket.kind === 'win5') {
    return `<div class="paper paper-authentic paper-win5" aria-label="${h(kindName)}の馬券">
      <div class="paper-stub">
        <span class="paper-brand-badge">UMAPT</span>
        <span class="paper-stub-venue">WIN5</span>
        <span class="paper-stub-num">5R</span>
      </div>
      <div class="paper-body">
        <div class="paper-head">
          <span class="paper-label">うまポイント 勝馬投票券</span>
          <span class="paper-day">${h(race.date)}</span>
        </div>
        <div class="paper-race-bar">
          <span class="paper-kind-box">WIN5</span>
          <span class="paper-race">5レース指定</span>
        </div>
        <div class="paper-win5-list">${ticket.races.map((r, i) => `<div class="paper-leg"><span class="paper-leg-no">${i + 1}</span><span>${h(r.date)}</span><strong>${h(r.venue)} ${r.number}R</strong></div>`).join('')}</div>
        <div class="paper-lines">${rows.map(l => `<div class="paper-line"><span class="paper-nums">${h(selectionText(l))}</span><span class="paper-dots" aria-hidden="true"></span><small class="paper-amt">${l.stake.toLocaleString('ja-JP')} pt</small></div>`).join('')}</div>
        <div class="paper-foot">
          <div class="paper-foot-row"><span>合計 <strong>${ticket.lines.length}点</strong></span><strong>${totalStake.toLocaleString('ja-JP')} pt</strong></div>
          <div class="paper-foot-meta"><span class="paper-barcode" aria-hidden="true">${barcodeSpans}</span><span class="paper-serial">${serial} · ${page + 1}/${pageCount(ticket)}</span></div>
        </div>
      </div>
    </div>`;
  }

  return `<div class="paper paper-authentic" aria-label="${h(kindName)}の馬券">
    <div class="paper-stub">
      <span class="paper-brand-badge">UMAPT</span>
      <span class="paper-stub-venue">${h(race.venue)}</span>
      <span class="paper-stub-num">${race.number}<small>R</small></span>
    </div>
    <div class="paper-body">
      <div class="paper-head">
        <span class="paper-label">うまポイント</span>
        <span class="paper-day">${h(ticketDateMeta(race))}</span>
      </div>
      <div class="paper-race-bar">
        <span class="paper-kind-box">${h(kindName)}</span>
        <div class="paper-race-titles">
          <div class="paper-race">${h(race.venue)} ${race.number}R</div>
          ${race.name ? `<div class="paper-name">${race.grade ? `[${h(race.grade)}] ` : ''}${h(race.name)}</div>` : ''}
        </div>
      </div>
      <div class="paper-lines">${rows.map(l => `<div class="paper-line"><span class="paper-nums">${h(selectionText(l))}</span><span class="paper-dots" aria-hidden="true"></span><small class="paper-amt">${l.stake.toLocaleString('ja-JP')} pt</small></div>`).join('')}</div>
      <div class="paper-foot">
        <div class="paper-foot-row"><span>合計 <strong>${ticket.lines.length}点</strong></span><strong>${totalStake.toLocaleString('ja-JP')} pt</strong></div>
        <div class="paper-foot-meta"><span class="paper-barcode" aria-hidden="true">${barcodeSpans}</span><span class="paper-serial">${serial} · ${page + 1}/${pageCount(ticket)}</span></div>
      </div>
    </div>
  </div>`;
}

export function ticketCanvas(ticket, page = 0, scale = 2) {
  const lines = ticket.lines.slice(page * 30, page * 30 + 30);
  const isWin5 = ticket.kind === 'win5';
  const race = ticket.races[0];
  const width = 420;
  const stubW = 72;
  const bodyX = stubW + 16;
  const bodyW = width - bodyX - 16;
  const headerH = isWin5 ? 208 : 114;
  const lineH = 26;
  const footerH = 74;
  const height = Math.max(248, headerH + lines.length * lineH + footerH);
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('画像を作成できません。');
  c.scale(scale, scale);

  // Authentic thermal ticket paper base
  c.fillStyle = '#f5f2e1';
  c.fillRect(0, 0, width, height);

  // Subtle security micro-stripe watermark
  c.strokeStyle = 'rgba(30, 82, 65, 0.055)';
  c.lineWidth = 1;
  for (let x = -height; x < width + height; x += 12) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + height, height);
    c.stroke();
  }

  // Outer border & top green accent hairline
  c.fillStyle = '#1b5e46';
  c.fillRect(0, 0, width, 4);
  c.strokeStyle = '#cfcbb4';
  c.lineWidth = 1;
  c.strokeRect(0.5, 0.5, width - 1, height - 1);

  // Left dark stub (Venue & Race Number)
  c.fillStyle = '#182b22';
  c.fillRect(0, 4, stubW, height - 4);

  c.fillStyle = '#d9e5dc';
  c.font = '700 9px ui-monospace, "Hiragino Sans", monospace';
  c.textAlign = 'center';
  c.textBaseline = 'top';
  c.fillText('UMAPT', stubW / 2, 16);

  c.strokeStyle = 'rgba(217, 229, 220, 0.25)';
  c.beginPath();
  c.moveTo(12, 32);
  c.lineTo(stubW - 12, 32);
  c.stroke();

  c.fillStyle = '#f6f3e4';
  const venueLabel = isWin5 ? 'WIN5' : race.venue;
  c.font = `700 ${venueLabel.length > 3 ? 13 : 16}px "Hiragino Sans", sans-serif`;
  c.fillText(venueLabel, stubW / 2, 46, stubW - 10);

  c.font = '800 26px ui-monospace, "Hiragino Sans", monospace';
  c.fillText(isWin5 ? '5R' : `${race.number}R`, stubW / 2, 78, stubW - 8);

  // Right body
  c.textAlign = 'left';
  c.fillStyle = '#53645a';
  c.font = '600 10px "Hiragino Sans", sans-serif';
  c.fillText('うまポイント', bodyX, 16);

  c.textAlign = 'right';
  c.font = '500 10px ui-monospace, "Hiragino Sans", monospace';
  c.fillText(isWin5 ? race.date : ticketDateMeta(race), width - 16, 16, bodyW - 72);

  // Kind dark box + Race title
  const kindName = TYPES[ticket.kind].name;
  c.fillStyle = '#182b22';
  c.fillRect(bodyX, 38, 66, 30);
  c.fillStyle = '#f6f3e4';
  c.textAlign = 'center';
  c.font = '700 13px "Hiragino Sans", sans-serif';
  c.fillText(kindName, bodyX + 33, 47, 60);

  c.textAlign = 'left';
  c.fillStyle = '#182b22';
  if (isWin5) {
    c.font = '700 18px "Hiragino Sans", sans-serif';
    c.fillText('5レース指定', bodyX + 76, 44, bodyW - 76);
    c.font = '500 11px ui-monospace, "Hiragino Sans", monospace';
    ticket.races.forEach((r, i) => {
      c.fillText(`${i + 1}. ${r.date}  ${r.venue} ${r.number}R`, bodyX, 82 + i * 20, bodyW);
    });
  } else {
    c.font = '700 18px "Hiragino Sans", sans-serif';
    c.fillText(`${race.venue} ${race.number}R`, bodyX + 76, 38, bodyW - 76);
    if (race.name) {
      c.fillStyle = '#3e5147';
      c.font = '600 11px "Hiragino Sans", sans-serif';
      c.fillText(`${race.grade ? `[${race.grade}] ` : ''}${race.name}`, bodyX + 76, 60, bodyW - 76);
    }
  }

  // Divider
  const rule = y => {
    c.strokeStyle = '#8b9987';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(bodyX, y);
    c.lineTo(width - 16, y);
    c.stroke();
  };
  rule(headerH - 16);

  // Lines
  lines.forEach((l, i) => {
    const y = headerH - 4 + i * lineH;
    c.fillStyle = '#182b22';
    c.textAlign = 'left';
    c.font = `700 ${isWin5 ? 12 : 16}px ui-monospace, "Hiragino Sans", monospace`;
    c.fillText(selectionText(l), bodyX, y, bodyW - 92);

    c.textAlign = 'right';
    c.font = '700 13px ui-monospace, "Hiragino Sans", monospace';
    c.fillText(`${l.stake.toLocaleString('ja-JP')} pt`, width - 16, y + 2, 90);
  });

  // Footer
  const footY = height - footerH + 8;
  rule(footY);
  c.fillStyle = '#182b22';
  c.textAlign = 'left';
  c.font = '700 12px "Hiragino Sans", sans-serif';
  c.fillText(`合計 ${ticket.lines.length}点`, bodyX, footY + 10);
  c.textAlign = 'right';
  c.font = '700 15px ui-monospace, "Hiragino Sans", monospace';
  c.fillText(`${sum(ticket.lines.map(l => l.stake)).toLocaleString('ja-JP')} pt`, width - 16, footY + 8);

  // Barcode & serial
  const serial = ticketSerial(ticket, page);
  const bars = barcodePattern(serial);
  let bx = bodyX;
  c.fillStyle = '#182b22';
  bars.forEach((w, idx) => {
    if (idx % 2 === 0 && bx + w < bodyX + 120) c.fillRect(bx, footY + 34, w, 16);
    bx += w;
  });
  c.fillStyle = '#53645a';
  c.textAlign = 'right';
  c.font = '500 10px ui-monospace, monospace';
  c.fillText(`${serial}  ${page + 1}/${pageCount(ticket)}`, width - 16, footY + 38);

  return canvas;
}

export async function shareTicket(ticket, page = 0) {
  const canvas = ticketCanvas(ticket, page, 3);
  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob(b => b ? resolve(b) : reject(new Error('画像を作成できません。')), 'image/png')
  );
  const file = new File([blob], `紙馬券-${ticket.races[0].date}-${page + 1}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] }) && navigator.share) {
    try { await navigator.share({ files: [file], title: '紙馬券' }); return 'shared'; }
    catch (error) { if (error.name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'downloaded';
}
