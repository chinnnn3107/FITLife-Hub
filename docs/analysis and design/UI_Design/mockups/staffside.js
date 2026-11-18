function staffSide(active){
  const items=[['home','Overview'],['login','Check-in'],['receipt','Counter checkout (POS)'],['users','Members'],['cal','PT schedule'],['cal','Group classes'],['tool','Stock'],['receipt','Invoices & revenue'],['bolt','Crowd & history'],['clock','My schedule']];
  return `<aside class="side"><div class="logo" style="padding:0 8px">FIT<span>LIFE</span></div><div class="mono" style="padding:0 8px 10px">Staff portal</div>
  <div class="tile" style="margin-bottom:12px"><div class="mono">Branch</div><b>Thảo Điền</b><div class="xs muted">Open 05:30 – 22:00</div></div>
  ${items.map(([i,t])=>`<div class="nav ${t===active?'on':''}">${I(i)}${t}</div>`).join('')}
  <div style="margin-top:auto" class="row tile"><div class="avatar">TH</div><div><b class="sm">Lê Thu Hà</b><div class="xs muted">Receptionist · Afternoon 14:00–22:00</div></div></div></aside>`;
}
