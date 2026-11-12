function staffSide(active){
  const items=[['home','Today'],['login','Check-in'],['receipt','Counter checkout'],['users','Members'],['cal','PT no-show'],['clock','My schedule'],['star','Spa visits']];
  return `<aside class="side"><div class="logo" style="padding:0 8px">FIT<span>LIFE</span></div><div class="mono" style="padding:0 8px 10px">Staff portal</div>
  <div class="tile" style="margin-bottom:12px"><div class="mono">Branch</div><b>Thảo Điền</b><div class="xs muted">Open 05:30 – 22:00</div></div>
  ${items.map(([i,t])=>`<div class="nav ${t===active?'on':''}">${I(i)}${t}</div>`).join('')}
  <div style="margin-top:auto" class="row tile"><div class="avatar">TH</div><div><b class="sm">Lê Thu Hà</b><div class="xs muted">Receptionist · 06:00–14:00</div></div></div></aside>`;
}
