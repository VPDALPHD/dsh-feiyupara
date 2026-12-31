// Also passed to Chromium's isolated world. Keep this function self-contained.
// Both decoders supply small 64 x 36 luminance samples, in playback order.
export function framePlan(duration, probes, roaming = false, subtitles = '') {
  let prev
  const rows = probes.map(p => {
    let delta = 0, bottom = 0
    if (prev && p.gray) {
      for (let j = 0; j < prev.length; j++) {
        const change = Math.abs(p.gray[j] - prev[j])
        delta += change
        if (j >= prev.length * 2 / 3) bottom += change
      }
      delta /= prev.length
      bottom *= 3 / prev.length
    }
    if (p.gray) prev = p.gray
    // Changes concentrated along the bottom often correspond to burned-in text.
    const caption = Math.max(0, bottom - delta * 1.25)
    const weight = Math.min(1, Math.max(delta / 26, caption / 5, p.cut ? 1 : 0))
    // All probes are local. Price the full frame sheet only if a scene needs it.
    let edges=0, bottomEdges=0, dark=0
    if(roaming && p.gray){
      for(let j=1;j<p.gray.length;j++){
        if(p.gray[j]<22 || p.gray[j]>242)dark++
        if(j%64&&Math.abs(p.gray[j]-p.gray[j-1])>32){
          edges++
          if(j>=p.gray.length*2/3)bottomEdges++
        }
      }
    }
    return { time: p.time, weight, caption, unclear:roaming && (!p.gray ||
      dark>=p.gray.length*.88 || (edges>0 && edges<p.gray.length*.007)),detail:edges>130 || bottomEdges>=18 }
  })
  const active = rows.filter(x => x.weight >= 0.18)
  const density = active.reduce((sum, x) => sum + x.weight, 0) / Math.max(1, probes.filter(x => x.gray).length - 1)
  const base = duration <= 4 ? 2 : duration <= 16 ? 3 : duration <= 60 ? 4 : duration <= 240 ? 6 : 8
  const limit = duration <= 4 ? 6 : duration <= 16 ? 9 : duration <= 60 ? 12 : 16
  const extra = Math.min(active.length, Math.ceil((limit - base) * Math.min(1, density * 2.5)))
  const cuts=rows.filter(x=>x.weight>.84).length
  const text=rows.some(x=>x.caption>=1.0 || x.detail) || subtitles.length>200
  const uncertain=rows.some(x=>x.unclear) || probes.length<3
  const supplement = !roaming || text || uncertain || cuts>Math.max(2,base-1)
  const ordinary = base + extra
  const concise = Math.min(ordinary, Math.max(duration<=4?2:3,base-1)+Math.min(cuts,2))
  const target = Math.min(rows.length, supplement?ordinary:concise, Math.max(1, Math.ceil(duration * 2)))
  // Preserve the endpoints. Fill major time gaps first, then favor distinct shots.
  function spread(pool, count, score) {
    if (!count) return []
    const picked = [pool[0]]
    if (count > 1 && pool.at(-1).time > pool[0].time) picked.push(pool.at(-1))
    while (picked.length < count) {
      let best, max = -1
      for (const item of pool) {
        const gap = Math.min(...picked.map(x => Math.abs(item.time - x.time)))
        if (!gap) continue
        const rank = gap * (1 + score(item))
        if (rank > max) { best = item; max = rank }
      }
      if (!best) break
      picked.push(best)
    }
    return picked.sort((a, b) => a.time - b.time)
  }
  const picked = spread(rows, target, x => 3 * x.weight)
  const captionRows = picked.filter(x => x.caption >= 1)
  const crops = captionRows.length >= 2 ? captionRows : picked
  const cropCount = Math.min(crops.length, captionRows.length >= 2 || target >= 12 ? 6 : target >= 6 ? 4 : 2)
  return {
    times: picked.map(x => x.time),
    cropTimes: !supplement ? [] : spread(crops, cropCount, x => Math.min(2, x.caption / 4)).map(x => x.time),
  }
}
