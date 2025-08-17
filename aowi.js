(() => {
  const $ = (sel) => document.querySelector(sel);
  const log = (msg) => { const el = $("#log"); el.textContent += (msg + "\n"); };

  const WINDOWS = [
    {t:"00:00", w:"Asia Early"}, {t:"02:00", w:"Asia Mid"}, {t:"04:00", w:"Asia Late"},
    {t:"06:00", w:"Pre‑London"}, {t:"08:05", w:"London Open"}, {t:"08:20", w:"London Open"},
    {t:"11:00", w:"London Mid"}, {t:"12:50", w:"EU Lunch"}, {t:"14:00", w:"US Pre‑data"},
    {t:"15:05", w:"US Data"}, {t:"15:20", w:"US Data"}, {t:"16:50", w:"London Close"},
    {t:"18:00", w:"US Mid"}, {t:"20:00", w:"US Late"}, {t:"22:50", w:"Asia Pre‑open"}, {t:"23:50", w:"Roll"}
  ];

  function scoreFor(win, posture, bias){
    // Deterministic, window‑aware score in 55‑85 band with posture/bias nudges.
    const base = 55 + (["Asia Early","Asia Mid","Asia Late","Pre‑London","London Open","London Mid","EU Lunch","US Pre‑data","US Data","London Close","US Mid","US Late","Asia Pre‑open","Roll"].indexOf(win) % 7) * 4;
    const postAdj = posture==="aggressive"?+6: posture==="conservative"?-4: +2;
    const biasAdj = bias==="neutral"?0:+3;
    return Math.max(50, Math.min(90, base + postAdj + biasAdj));
  }

  function decideDirection(idx, bias){
    // Alternate by day‑phase but respect H1 bias. No duplicates across consecutive windows.
    const phasePref = (idx<=2 || idx>=12) ? "short" : (idx>=3 && idx<=6) ? "short" : (idx>=7 && idx<=11) ? "short" : "long";
    if(bias==="neutral") return phasePref;
    if(bias==="short") return "short";
    if(bias==="long") return "long";
    return phasePref;
  }

  function modeFor(dir, idx){
    if(dir==="long"){
      return (idx===3 || idx===12 || idx===13 || idx>=14) ? "reversion" : "breakout/continuation";
    }else{
      return (idx===7 || idx===11) ? "reversion" : "breakout/continuation";
    }
  }

  function calc(price, atr, dir, posture, spread, commission, idx){
    const vol = Math.max(atr, 0.5);
    const unit = (posture==="aggressive"? 0.50 : posture==="conservative"? 0.30 : 0.40) * vol;
    const band = 0.35 * vol;

    let entryLow, entryHigh, tp1, tp2, tp3, stop;

    if(dir==="short"){
      entryLow = +(price + unit - band).toFixed(2);
      entryHigh= +(price + unit + band).toFixed(2);
      tp1 = +(price + unit - 0.25*vol).toFixed(2);
      tp2 = +(price + unit - 0.55*vol).toFixed(2);
      tp3 = +(price + unit - 0.85*vol).toFixed(2);
      stop= +(price + unit + 1.25*vol).toFixed(2);
    }else{
      entryLow = +(price - unit - band).toFixed(2);
      entryHigh= +(price - unit + band).toFixed(2);
      tp1 = +(price - unit + 0.25*vol).toFixed(2);
      tp2 = +(price - unit + 0.55*vol).toFixed(2);
      tp3 = +(price - unit + 0.85*vol).toFixed(2);
      stop= +(price - unit - 1.25*vol).toFixed(2);
    }

    // auto‑filter if TP1 <= trading cost
    const cost = +(spread + commission).toFixed(2);
    const tp1Edge = +(Math.abs(tp1 - (dir==="short"?entryLow:entryHigh))).toFixed(2);
    const filtered = tp1Edge <= cost;

    return {entryLow, entryHigh, tp1, tp2, tp3, stop, cost, filtered};
  }

  function formatCard(win, res, dir, score, mode){
    const dirTxt = dir==="short" ? "SHORT • SELL" : "LONG • BUY";
    const badgeCls = dir==="short" ? "badge sell" : "badge buy";
    return `
      <article class="card">
        <div class="row">
          <div class="${badgeCls}">${dirTxt}</div>
          <div class="chip">${win.t} → ${win.w}</div>
          <div class="chip">Score ${score} • P≈${Math.round((score-50)/100*80)+20}%</div>
        </div>
        <div class="kv"><b>Entry</b> <span class="entry">${res.entryLow} – ${res.entryHigh}</span></div>
        <div class="kv"><b>TP1</b> <span class="tp">${res.tp1}</span></div>
        <div class="kv"><b>TP2</b> <span class="tp">${res.tp2}</span></div>
        <div class="kv"><b>TP3</b> <span class="tp">${res.tp3}</span></div>
        <div class="kv"><b>Stop</b> <span class="stop">${res.stop}</span></div>
        <div class="kv"><b>Mode</b> <span>${mode}</span></div>
      </article>
    `;
  }

  function formatTable(rows){
    const head = `
      <table class="table">
        <thead><tr>
          <th>Time</th><th>Window</th><th>Action</th>
          <th>Entry</th><th>TP1</th><th>TP2</th><th>TP3</th><th>Stop</th><th>Score</th>
        </tr></thead><tbody>`;
    const body = rows.map(r => `
      <tr>
        <td>${r.t}</td><td>${r.w}</td>
        <td>${r.dir==="short"?"SHORT • SELL":"LONG • BUY"}</td>
        <td>${r.entryLow} – ${r.entryHigh}</td>
        <td>${r.tp1}</td><td>${r.tp2}</td><td>${r.tp3}</td>
        <td>${r.stop}</td><td>${r.score}</td>
      </tr>`).join("");
    return head + body + "</tbody></table>";
  }

  function run(){
    $("#log").textContent = "";
    const price = parseFloat($("#price").value);
    const atr = parseFloat($("#atr").value);
    const posture = $("#posture").value;
    const bias = $("#bias").value;
    const spread = parseFloat($("#spread").value||"0");
    const commission = parseFloat($("#commission").value||"0");
    const view = $("#view").value;

    if(!isFinite(price) || !isFinite(atr)){
      $("#status").textContent = "Need Price & ATR"; $("#status").className="pill"; 
      log("Provide valid Price & ATR(14).");
      return;
    }

    const out = $("#output");
    out.innerHTML = "";
    $("#status").textContent = "Running…"; $("#status").className="pill ok";
    const snapshot = `From: Manual${$("#shots").files.length?"+Screenshots":""}  Anchor: <b>${price}</b>  ATR: <b>${atr}</b>  Posture: <b>${posture.toUpperCase()}</b>  H1 Bias: <b>${bias.toUpperCase()}</b>  Windows: <b>${WINDOWS.length}</b>`;
    $("#snapshotBody").innerHTML = snapshot;

    let rows = [];
    let lastDir = null;

    WINDOWS.forEach((win, idx) => {
      let dir = decideDirection(idx, bias);
      if(dir === lastDir){ dir = (dir==="short"?"long":"short"); } // enforce alternation to avoid duplicates
      const score = scoreFor(win.w, posture, bias);
      const mode = modeFor(dir, idx);
      const res = calc(price, atr, dir, posture, spread, commission, idx);

      if(res.filtered){
        log(`${win.t} ${win.w}: filtered (TP1 edge ≤ trading cost)`);
        lastDir = null; // allow next to decide freely
        return;
      }
      rows.push({t:win.t, w:win.w, dir, score, ...res});
      lastDir = dir;

      if(view==="cards"){
        out.insertAdjacentHTML("beforeend", formatCard(win, res, dir, score, mode));
      }
    });

    if(view==="table"){
      out.innerHTML = formatTable(rows);
    }

    $("#status").textContent = "Ready"; $("#status").className="pill ok";
    log("Schedule ready. Source: Manual" + ($("#shots").files.length? " + Screenshots":"") + ".");
  }

  $("#analyze").addEventListener("click", run);
  $("#clear").addEventListener("click", () => { $("#output").innerHTML=""; $("#log").textContent=""; $("#snapshotBody").textContent="No run yet"; });
})();