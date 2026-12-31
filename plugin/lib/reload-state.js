export function reloadState(fish) {
  const jobs = [...fish.jobs.values()]
  const counts = {
    receiving: fish.receiving || 0,
    deciding: fish.wake.pending.size + fish.wake.active.size + fish.wake.tasks.size,
    pending: fish.pending.size,
    generating: jobs.filter(j => !j.sending && !j.drawing).length,
    waitingImage: jobs.filter(j => !j.sending && j.drawing).length,
    sending: jobs.filter(j => j.sending).length,
    work: fish.work.jobs.size,
    compacting: fish.compactions.rooms.size,
    panelDrawing: fish.panelDrawing || 0,
    qq: fish.bridge.pending.size,
  }
  return { counts, idle: fish.alive && Object.values(counts).every(n => n === 0) }
}

// Answer each probe once. An old reply cannot authorize a later deployment.
export function monitorReload(fish, started) {
  const { db } = fish
  let last
  const timer = setInterval(() => {
    try {
      const id = db.get('reloadProbe')
      if (!id || id === last || typeof id !== 'string') return
      db.set('reloadReply', { id, started, at: Date.now(), ...reloadState(fish) })
      last = id
    } catch (error) {
      if (fish.alive) console.warn('肥鱼重载状态读取失败', error.message)
    }
  }, 500)
  timer.unref()
  return () => clearInterval(timer)
}
