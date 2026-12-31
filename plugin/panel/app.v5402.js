// 教我说话 · 说话卡面板
// 通过 AstrBot 插件视图 bridge 与插件后端通信（window.AstrBotPluginView）。

import { cardExamples, displayExamples, encodeExamples, pastedExamples } from './negative-examples.js'

const bridge = window.AstrBotPluginView || window.AstrBotPluginPage;
const $ = (id) => document.getElementById(id);
const ACTIVE_MODULE =
  window.__QQ_FISH_SPEECH_MODULE__ === "guide" || window.__QQ_FISH_SPEECH_MODULE__ === "cards"
    ? window.__QQ_FISH_SPEECH_MODULE__
    : "all";

const state = {
  status: "active",
  keyword: "",
  items: [],
  page: 1,
  pageSize: 9,
  total: 0,
  sort: "time",
  direction: "desc",
  requestId: 0,
  editing: null,
  tagClassifyId: 0,
  pendingDelete: 0,
  pendingTimer: null,
};

const listEl = $("list");
const statsEl = $("stats");
const toastEl = $("toast");

/* ------------------------------------------------------------ 工具函数 */
function toast(message, isError = false) {
  toastEl.textContent = message;
  toastEl.className = "toast show" + (isError ? " error" : "");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    toastEl.className = "toast" + (isError ? " error" : "");
  }, 2400);
}

function fmtTime(ts) {
  if (!ts) return "—";
  const d = new Date(ts * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function parseTags(raw) {
  return String(raw || "")
    .replace(/，/g, ",")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

/* ------------------------------------------------------------ 数据 */
let pageExit = null;
async function load({ turn = 0, scroll = false } = {}) {
  pageExit?.cancel();
  pageExit = null;
  const requestId = ++state.requestId;
  listEl.setAttribute("aria-busy", "true");
  $("card-prev").disabled = true;
  $("card-next").disabled = true;
  try {
    const data = await bridge.apiGet("cards", {
      status: state.status,
      q: state.keyword,
      limit: state.pageSize,
      page: state.page,
      sort: state.sort,
      direction: state.direction,
    });
    if (requestId !== state.requestId) return;
    // Keep the old page readable while fetching. Only animate a confirmed page turn.
    if (turn && listEl.childElementCount && matchMedia("(prefers-reduced-motion: no-preference)").matches) {
      const exit = listEl.animate([
        { opacity: 1, transform: "translateX(0)" },
        { opacity: 0, transform: "translateX(" + (-turn * 12) + "px)" },
      ], { duration: 120, easing: "ease-in", fill: "forwards" });
      pageExit = exit;
      await exit.finished.catch(() => {});
      if (requestId !== state.requestId) return;
      exit.cancel();
      pageExit = null;
    }
    if (turn) listEl.dataset.turn = turn > 0 ? "next" : "prev";
    else delete listEl.dataset.turn;
    state.items = data.items || [];
    state.total = data.total ?? state.items.length;
    state.page = data.page || 1;
    renderStats(data.stats || {});
    renderList();
    renderPagination();
    if (scroll) $("cards-title").scrollIntoView({ block: "start" });
  } catch (error) {
    if (requestId !== state.requestId) return;
    listEl.innerHTML = "";
    const box = document.createElement("div");
    box.className = "empty";
    box.textContent = "读取失败：" + (error && error.message ? error.message : error);
    listEl.appendChild(box);
    $("card-range").textContent = "";
    $("card-page").textContent = "—";
    toast("读取失败", true);
  } finally {
    if (requestId === state.requestId) listEl.setAttribute("aria-busy", "false");
  }
}

function renderPagination() {
  const pages = Math.max(1, Math.ceil(state.total / state.pageSize));
  const start = (state.page - 1) * state.pageSize;
  $("card-range").textContent = state.total
    ? `${start + 1}–${start + state.items.length} / 共 ${state.total} 张`
    : "共 0 张";
  $("card-page").textContent = `${state.page} / ${pages}`;
  $("card-prev").disabled = state.page <= 1;
  $("card-next").disabled = state.page >= pages;
}

function renderStats(stats) {
  if (ACTIVE_MODULE === "guide") return;
  const chips = [
    ["生效中", stats.active ?? 0],
    ["已归档", stats.archived ?? 0],
    ["注入总次数", stats.uses ?? 0],
    ["平均权重", stats.avg_weight ?? 0],
    ["打回命中总次数", stats.hits ?? 0],
  ];
  const settingsButton = $("cfg-btn");
  statsEl.replaceChildren(settingsButton);
  for (const [label, value] of chips) {
    const chip = document.createElement("div");
    chip.className = "chip";
    const b = document.createElement("b");
    b.textContent = String(value);
    const s = document.createElement("span");
    s.textContent = label;
    chip.append(b, s);
    settingsButton.before(chip);
  }
}

/* ------------------------------------------------------------ 渲染 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function renderList() {
  listEl.innerHTML = "";
  if (!state.items.length) {
    const empty = el("div", "empty");
    if (state.keyword) {
      empty.textContent = "没搜到匹配的说话卡。";
    } else if (state.status === "archived") {
      empty.textContent = "还没有归档的卡。";
    } else {
      empty.append(
        document.createTextNode("还没有说话卡。私聊里教它一句，例如："),
      );
      const code = el("code", "", "这样不对，AI 味太重了，应该说……");
      empty.append(code, document.createElement("br"));
      empty.append(document.createTextNode("也可以点右上角「＋ 新建卡片」手动写一张。"));
    }
    listEl.appendChild(empty);
    return;
  }
  for (const card of state.items) listEl.appendChild(renderCard(card));
}

function renderCard(card) {
  const box = el("div", "card" + (card.status === "archived" ? " archived" : ""));
  box.dataset.id = String(card.id);

  const head = el("div", "card-head");
  head.append(el("span", "card-id", `#${card.id}`));
  const scene = el("div", "scene" + (card.scene ? "" : " muted"), card.scene || "通用场景");
  head.append(scene);
  if (card.source === "bundled") head.append(el("span", "tag", "内置规则"));
  if (card.status === "archived") head.append(el("span", "tag", "已归档"));
  box.append(head);

  if (card.bad) {
    const line = el("div", "line bad");
    line.append(el("span", "mark", "✗"));
    line.append(el("span", "val", displayExamples(card)));
    box.append(line);
  }
  if (card.good) {
    const line = el("div", "line good");
    line.append(el("span", "mark", "✓"));
    line.append(el("span", "val", card.good));
    box.append(line);
  }
  if (card.principle) box.append(el("div", "principle", "要点：" + card.principle));

  const foot = el("div", "card-foot");
  const metaBits = [
    `权重 ${Number(card.weight || 0).toFixed(1)}`,
    `注入 ${card.use_count || 0} 次`,
    `打回命中 ${card.return_count || 0} 次`,
    card.review_reps ? `复习 ${card.review_reps} 次` : "未复习",
    fmtTime(card.created_at),
  ];
  foot.append(el("div", "meta", metaBits.join(" · ")));
  for (const tag of (card.tags || []).slice(0, 3)) foot.append(el("span", "tag", tag));

  const editBtn = el("button", "act", "编辑");
  editBtn.addEventListener("click", () => openEditor(card));
  foot.append(editBtn);

  const toggleBtn = el(
    "button",
    "act",
    card.status === "archived" ? "恢复" : "归档",
  );
  toggleBtn.addEventListener("click", async () => {
    const action = card.status === "archived" ? "restore" : "archive";
    await callAction(card.id, action, card.status === "archived" ? "已恢复" : "已归档");
  });
  foot.append(toggleBtn);

  const delBtn = el("button", "act danger", "删除");
  delBtn.addEventListener("click", async () => {
    if (state.pendingDelete !== card.id) {
      state.pendingDelete = card.id;
      delBtn.textContent = "确认删除";
      delBtn.classList.add("confirm");
      clearTimeout(state.pendingTimer);
      state.pendingTimer = setTimeout(() => {
        if (state.pendingDelete === card.id) {
          state.pendingDelete = 0;
          delBtn.textContent = "删除";
          delBtn.classList.remove("confirm");
        }
      }, 4000);
      return;
    }
    state.pendingDelete = 0;
    delBtn.textContent = "删除";
    delBtn.classList.remove("confirm");
    await callAction(card.id, "delete", "已删除");
  });
  foot.append(delBtn);

  box.append(foot);
  return box;
}

async function callAction(id, action, okText) {
  try {
    await bridge.apiPost(`cards/${id}/${action}`, {});
    toast(okText);
    await load();
  } catch (error) {
    toast((error && error.message) || "操作失败", true);
  }
}

/* ------------------------------------------------------------ 编辑器 */
function setTagAutoError(message = "") {
  const errEl = $("f-tags-err");
  const input = $("f-tags");
  if (input) input.classList.toggle("invalid", Boolean(message));
  if (errEl) {
    errEl.textContent = message;
    errEl.classList.toggle("hidden", !message);
  }
}

const lessonParams = new URLSearchParams(location.search)
const embeddedLesson = lessonParams.get('lesson')==='1' && ACTIVE_MODULE==='cards'
const editHit = embeddedLesson && lessonParams.has('editId')
const inlineLesson = embeddedLesson && !editHit
const commentLesson = inlineLesson && ['bili:comment','douyin:comment'].includes(lessonParams.get('target'))
const testOnlyHint = commentLesson ? '保存后沿用原评论上下文测试，不会公开发布。' : '保存后自动测试，不会发送到 QQ。'
let sceneChanged=false, lessonBusy=false, lessonSeed
// The classroom runs in its own iframe. Keep the same chip interactions as
// the listening keywords, with a literal edit mode for complete sentences.
const negatives = (() => {
  const box = $('bad-box'), input = $('f-bad'), merge = $('bad-merge')
  let values = [], editing = -1, original = null, previous = null
  function pending(whole = false) {
    const list = values.slice()
    const text = input.value.trim()
    if (editing >= 0) list.splice(editing, 1, text)
    else list.push(...(whole ? [text] : pastedExamples(text)))
    return [...new Set(list.filter(Boolean))]
  }
  function render(list, at = -1, restore = null) {
    values = list
    editing = at
    previous = restore
    merge.hidden = !restore
    input.value = list[at] || ''
    input.placeholder = at >= 0 ? '回车确认，Esc 取消' : list.length ? '继续添加反例' : '输入或粘贴，用空格、逗号、顿号、句号或 / 分隔'
    input.setAttribute('aria-label', at >= 0 ? '修改反例' : '添加反例')
    const chips = document.createDocumentFragment()
    list.forEach((text, i) => {
      if (i === at) return
      const chip = el('span','bad-chip')
      const name = el('button','bad-name',text)
      const remove = el('button','bad-remove','×')
      name.type = remove.type = 'button'
      name.title = '点击修改整条反例'
      name.setAttribute('aria-label','修改反例 ' + text)
      remove.setAttribute('aria-label','删除反例 ' + text)
      name.onclick = () => {
        const current = pending()
        render(current, current.indexOf(text))
        input.focus()
        input.select()
      }
      remove.onclick = () => {
        render(pending().filter(item => item !== text))
        change()
      }
      chip.append(name,remove)
      chips.append(chip)
    })
    for (const node of box.querySelectorAll('.bad-chip')) node.remove()
    box.insertBefore(chips, input)
    if (values.length) box.scrollTop = box.scrollHeight
  }
  function change() {
    input.dispatchEvent(new Event('input', { bubbles:true }))
    input.focus()
  }
  function commit(whole) {
    const items = pending(whole)
    const text = input.value.trim()
    const restore = !whole && editing < 0 && pastedExamples(text).length > 1
      ? [...new Set([...values, text])] : null
    render(items, -1, restore)
    change()
  }
  function restoreSentence() {
    if (!previous) return
    render(previous)
    change()
  }
  merge.onclick = restoreSentence
  box.addEventListener('click', e => { if (e.target === box) input.focus() })
  input.addEventListener('input', () => {
    if (input.value) {
      previous = null
      merge.hidden = true
    }
  })
  input.addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode === 229) {
      if (e.key === 'Enter' || e.key === 'Escape') e.stopPropagation()
      return
    }
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() === 'z' && !input.value && previous) {
        e.preventDefault()
        restoreSentence()
      }
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      commit(e.shiftKey)
    } else if (e.key === 'Escape' && editing >= 0) {
      e.stopPropagation()
      render(values)
    } else if (e.key === 'Backspace' && !input.value && editing < 0 && values.length) {
      e.preventDefault()
      render(values, values.length - 1)
    }
  })
  input.addEventListener('paste', e => {
    const text = e.clipboardData?.getData('text/plain')
    if (!text) return
    if (text.trim().length > 1800) {
      e.preventDefault()
      toast('反例过长，请缩短到 1800 字以内')
      return
    }
    if (editing >= 0 || input.value) return
    e.preventDefault()
    const parts = pastedExamples(text)
    const sentence = text.replace(/[\r\n]+/g, ' ').trim()
    if (!parts.length) { input.value = sentence; change(); return }
    const restore = parts.length > 1 ? [...new Set([...values, sentence])] : null
    render([...new Set([...values, ...parts])], -1, restore)
    change()
  })
  return {
    open(card) {
      const items = cardExamples(card)
      original = card?.bad ? {text:card.bad, items} : null
      render(items)
    },
    seed(text) {
      original = null
      render(text ? [text.replace(/[\r\n]+/g, ' ').trim()] : [])
    },
    text() {
      const items = pending()
      if (original && original.items.length === items.length && items.every((item,i) => item === original.items[i]))
        return original.text
      return encodeExamples(items)
    },
    finish() {
      if (editing >= 0 || input.value.trim()) render(pending())
    },
  }
})()

function readCardForm() {
  return {
    scene: $("f-scene").value.trim(),
    bad: negatives.text(),
    good: $("f-good").value.trim(),
    principle: $("f-principle").value.trim(),
    tags: parseTags($("f-tags").value),
    weight: Number($("f-weight").value || 1.5),
  };
}
async function lessonCall(op, cardId, draft) {
  const response=await fetch('/qq-fish/api',{
    method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-QQ-Fish':'1'},
    body:JSON.stringify({op,bot:lessonParams.get('bot'),target:lessonParams.get('target'),id:Number(lessonParams.get('id')),cardId,draft})
  })
  const result=await response.json()
  if(!response.ok||!result.ok)throw Error(result.error||'请求失败，请重试')
  return result.value
}
function lessonBusySet(value) {
  lessonBusy=value
  $('lesson-undo').disabled=value
  for(const control of $('mask').querySelectorAll('input,textarea,#dlg-save,#f-tags-auto,.bad-chip button,#bad-merge'))control.disabled=value
  $('dlg-save').disabled=value||!lessonSeed
}
function lessonChanged() {
  if (!inlineLesson) return
  $('lesson-result').hidden=true
  $('lesson-status').textContent=testOnlyHint
}
let existingLesson=false, deletingLesson=false
function undoLesson() {
  const id=state.editing?.id
  if (!id || deletingLesson || lessonBusy) return
  const hint=existingLesson ? '本次教学更新了已有卡片。确定后会删除整张卡片，无法恢复。' : commentLesson ? '删除后无法恢复，原评论会保留。' : '删除后无法恢复，原聊天消息会保留。'
  openConfirm('是否撤销本次教学并删除说话卡 #'+id+'？', async ()=>{
    deletingLesson=true
    lessonBusySet(true)
    $('dlg-err').textContent=''
    $('lesson-status').textContent='正在撤销…'
    try {
      const result=await bridge.apiPost('cards/'+id+'/delete',{})
      if(!result?.ok) throw Error(result?.message||'删除失败，请重试')
      closeEditor()
    } catch(error) {
      $('lesson-status').textContent=''
      $('dlg-err').textContent='撤销失败，'+error.message
      deletingLesson=false
      lessonBusySet(false)
    }
  },{title:'撤销教学',hint})
  $('mask').inert=true
  $('confirm-cancel').focus()
}
async function testSavedLesson(result) {
  if(!state.editing) existingLesson=result.created===false
  $('lesson-undo').hidden=false
  state.editing={id:result.id,status:'active'}
  sceneChanged=true
  $('dlg-title').textContent='说话卡 #'+result.id
  $('dlg-save').textContent='测试中…'
  $('lesson-status').textContent='已保存，正在测试…'
  const output=$('lesson-result')
  output.hidden=false
  output.textContent=commentLesson?'正在用这张卡重新生成评论…':'正在用这张卡重新生成回复…'
  output.scrollIntoView({block:'nearest'})
  try {
    const r=await lessonCall('lessonTest',result.id)
    output.textContent='应用说话卡 #'+result.id+' 后 · '+(r.exact?'原始上下文':'历史记录重建')+'\n'+r.text
      +(r.hit?.length?'\n仍命中反例 #'+r.hit.join('、#'):'')
    $('lesson-status').textContent='已保存并完成测试。'
  } catch(error) {
    output.textContent=error.message
    $('lesson-status').textContent='已保存，测试失败，可重试。'
  }
  output.scrollIntoView({block:'nearest'})
}
async function startLesson() {
  document.documentElement.classList.add('inline-lesson')
  $('mask').addEventListener('input',lessonChanged)
  $('f-scene').addEventListener('input',()=>sceneChanged=true)
  openEditor(null)
  $('lesson-undo').addEventListener('click',undoLesson)
  $('dlg-save').textContent='保存并测试'
  $('dlg-cancel').textContent='关闭'
  lessonBusySet(true)
  $('lesson-status').textContent=commentLesson?'正在读取原评论…':'正在读取消息…'
  try {lessonSeed=await lessonCall('lessonSeed')}
  catch(error){$('lesson-status').textContent=error.message;return}
  negatives.seed(lessonSeed.bad)
  $('f-scene').value=lessonSeed.scene
  $('lesson-mode').textContent=lessonSeed.exact?'测试沿用原始上下文和模型，仅在此预览。':'这条消息没有原始快照，测试将使用当时的聊天记录重建上下文。'
  $('lesson-status').textContent=testOnlyHint
  $('scene-state').textContent='正在提炼场景…'
  lessonBusySet(false)
  try {
    const {scene}=await lessonCall('lessonScene')
    if (!sceneChanged&&!state.editing&&!lessonBusy) $('f-scene').value=scene
  }catch{}finally{$('scene-state').textContent='可修改'}
}

function openEditor(card) {
  state.editing = card || null;
  state.tagClassifyId += 1;
  $("dlg-title").textContent = card ? `编辑说话卡 #${card.id}` : "新建说话卡";
  $("f-scene").value = card ? card.scene || "" : "";
  negatives.open(card);
  $("f-good").value = card ? card.good || "" : "";
  $("f-principle").value = card ? card.principle || "" : "";
  $("f-tags").value = card ? (card.tags || []).join(",") : "";
  $("f-weight").value = card ? Number(card.weight || 1.5).toFixed(1) : "1.5";
  $("dlg-err").textContent = "";
  setTagAutoError("");
  const autoBtn = $("f-tags-auto");
  if (autoBtn) {
    autoBtn.disabled = false;
    autoBtn.textContent = "自动识别";
  }
  $("mask").classList.remove("hidden");
  window.__QQ_FISH_SYNC_MODAL__?.();
  setTimeout(() => $("f-scene").focus({ preventScroll: true }), 30);
}

function closeEditor() {
  if(embeddedLesson){ window.parent.postMessage({type:'lesson-close'},location.origin); return }
  state.tagClassifyId += 1;
  $("mask").classList.add("hidden");
  window.__QQ_FISH_SYNC_MODAL__?.();
  state.editing = null;
}

async function autoClassifyTags() {
  const scene = $("f-scene").value.trim();
  const bad = negatives.text();
  const good = $("f-good").value.trim();
  const principle = $("f-principle").value.trim();
  $("dlg-err").textContent = "";
  if (!scene && !bad && !good && !principle) {
    setTagAutoError("说话卡内容为空，请先填写场景、反例、正例或要点后再识别。");
    return;
  }
  setTagAutoError("");
  const btn = $("f-tags-auto");
  const reqId = ++state.tagClassifyId;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "识别中…";
  }
  try {
    const payload = { scene, bad, good, principle };
    if (state.editing && state.editing.id) payload.id = state.editing.id;
    const result = await bridge.apiPost("cards/classify_tags", payload);
    if (reqId !== state.tagClassifyId) return;
    const tags = Array.isArray(result && result.tags)
      ? result.tags.map((t) => String(t || "").trim()).filter(Boolean)
      : [];
    if (!tags.length) {
      setTagAutoError("向量模型未返回有效标签，请检查向量模型配置或补充卡片内容。");
      return;
    }
    $("f-tags").value = tags.join(",");
    lessonChanged()
    setTagAutoError("");
    toast(`已识别标签：${tags.join("、")}`);
  } catch (error) {
    if (reqId !== state.tagClassifyId) return;
    setTagAutoError((error && error.message) || "向量模型分类失败，请检查向量模型配置。");
  } finally {
    if (reqId === state.tagClassifyId && btn) {
      btn.disabled = false;
      btn.textContent = "自动识别";
    }
  }
}

async function save() {
  if (inlineLesson && (lessonBusy || !lessonSeed || $("mask").inert)) return
  if ($("dlg-save").disabled) return;
  negatives.finish();
  const payload = readCardForm();
  if (payload.bad.length > 1800) {
    $("dlg-err").textContent = "反例过长，请缩短到 1800 字以内。";
    return;
  }
  if (!payload.bad && !payload.good) {
    $("dlg-err").textContent = "反例和正例至少要填一个。";
    return;
  }
  if (state.editing) {
    payload.id = state.editing.id;
    payload.status = state.editing.status;
  }
  $("dlg-save").disabled = true;
  if(inlineLesson){lessonBusySet(true);$('dlg-err').textContent='';$('lesson-result').hidden=true;$('lesson-status').textContent='';$('dlg-save').textContent='保存中…'}
  try {
    const result = await bridge.apiPost("cards/save", payload);
    if(inlineLesson){if(!result?.id || result.ok===false)throw Error(result?.message||"保存失败，请重试");await testSavedLesson(result);return}
    closeEditor();
    if (editHit) return;
    toast(result && result.created === false ? "已更新" : "已保存");
    await load();
  } catch (error) {
    $("dlg-err").textContent =
      (error && error.message) || "保存失败，请检查内容后重试。";
  } finally {
    $("dlg-save").disabled = false;
    if(inlineLesson){$('dlg-save').textContent='保存并测试';lessonBusySet(false)}
  }
}

/* ------------------------------------------------------------ 带动画的自定义下拉选择器 */
let activeSelectCtx = null;

function closeActiveSelect(restoreFocus = false) {
  const ctx = activeSelectCtx;
  if (!ctx) return;
  activeSelectCtx = null;
  ctx.wrap.classList.remove("is-open");
  ctx.trigger.setAttribute("aria-expanded", "false");
  const menu = ctx.menu;
  if (menu) {
    menu.classList.remove("open");
    setTimeout(() => {
      if (menu.parentNode) menu.remove();
    }, 180);
  }
  if (restoreFocus && ctx.trigger && document.contains(ctx.trigger)) {
    ctx.trigger.focus({ preventScroll: true });
  }
}

function positionSelectMenu(trigger, menu) {
  const rect = trigger.getBoundingClientRect();
  const margin = 8;
  const gap = 5;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(Math.max(rect.width, 120), vw - margin * 2);
  let left = rect.left;
  if (left + width > vw - margin) left = Math.max(margin, vw - margin - width);
  menu.style.width = `${Math.round(width)}px`;
  menu.style.left = `${Math.round(left)}px`;

  const availBelow = vh - rect.bottom - gap - margin;
  const availAbove = rect.top - gap - margin;
  const naturalH = Math.min(menu.scrollHeight || 220, 240);
  const placeTop = availBelow < Math.min(naturalH, 160) && availAbove > availBelow;
  menu.dataset.placement = placeTop ? "top" : "bottom";
  const maxH = Math.max(88, Math.min(240, placeTop ? availAbove : availBelow));
  menu.style.maxHeight = `${Math.floor(maxH)}px`;
  if (placeTop) {
    menu.style.top = "auto";
    menu.style.bottom = `${Math.round(vh - rect.top + gap)}px`;
  } else {
    menu.style.bottom = "auto";
    menu.style.top = `${Math.round(rect.bottom + gap)}px`;
  }
}

function enhanceSelect(select, { compact = false } = {}) {
  if (!select || select.dataset.enhanced === "1") return select?.closest?.(".ui-select") || select;
  select.dataset.enhanced = "1";
  select.classList.add("ui-select-native");
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");

  const wrap = el("div", "ui-select" + (compact ? " compact" : ""));
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "ui-select-trigger";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  const ariaLabel = select.getAttribute("aria-label");
  if (ariaLabel) trigger.setAttribute("aria-label", ariaLabel);

  const labelEl = el("span", "ui-select-label");
  const caret = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  caret.setAttribute("class", "ui-select-caret");
  caret.setAttribute("viewBox", "0 0 16 16");
  caret.setAttribute("width", "14");
  caret.setAttribute("height", "14");
  caret.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M4 6l4 4 4-4");
  caret.append(path);
  trigger.append(labelEl, caret);

  const syncLabel = () => {
    const opt = select.selectedOptions && select.selectedOptions[0];
    const text = opt ? opt.textContent : "";
    labelEl.textContent = text;
    trigger.title = text;
    trigger.disabled = Boolean(select.disabled);
  };
  syncLabel();

  if (select.parentNode) {
    select.parentNode.insertBefore(wrap, select);
  }
  wrap.append(trigger, select);

  const openMenu = () => {
    if (select.disabled) return;
    if (activeSelectCtx && activeSelectCtx.select === select) {
      closeActiveSelect(true);
      return;
    }
    closeActiveSelect(false);

    const menu = el("div", "ui-select-menu" + (compact ? " compact" : ""));
    menu.setAttribute("role", "listbox");
    if (ariaLabel) menu.setAttribute("aria-label", ariaLabel);

    const options = Array.from(select.options);
    const items = [];
    options.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ui-select-opt";
      btn.setAttribute("role", "option");
      const isSelected = opt.value === select.value;
      btn.classList.toggle("selected", isSelected);
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
      btn.disabled = Boolean(opt.disabled);

      const textSpan = el("span", "ui-select-opt-text", opt.textContent || "");
      btn.append(textSpan);
      if (isSelected) {
        const check = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        check.setAttribute("class", "ui-select-check");
        check.setAttribute("viewBox", "0 0 16 16");
        check.setAttribute("width", "14");
        check.setAttribute("height", "14");
        check.setAttribute("aria-hidden", "true");
        const cp = document.createElementNS("http://www.w3.org/2000/svg", "path");
        cp.setAttribute("d", "M3.5 8.5l3 3 6-6.5");
        check.append(cp);
        btn.append(check);
      }

      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const prev = select.value;
        select.value = opt.value;
        syncLabel();
        closeActiveSelect(true);
        if (prev !== select.value) {
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
      btn.addEventListener("keydown", (ev) => {
        if (ev.key === "ArrowDown") {
          ev.preventDefault();
          const next = items[(idx + 1) % items.length];
          if (next) next.focus();
        } else if (ev.key === "ArrowUp") {
          ev.preventDefault();
          const prevBtn = items[(idx - 1 + items.length) % items.length];
          if (prevBtn) prevBtn.focus();
        } else if (ev.key === "Home") {
          ev.preventDefault();
          if (items[0]) items[0].focus();
        } else if (ev.key === "End") {
          ev.preventDefault();
          if (items[items.length - 1]) items[items.length - 1].focus();
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          closeActiveSelect(true);
        }
      });

      items.push(btn);
      menu.append(btn);
    });

    document.body.append(menu);
    positionSelectMenu(trigger, menu);
    wrap.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
    activeSelectCtx = { select, wrap, trigger, menu, syncLabel };

    requestAnimationFrame(() => {
      if (activeSelectCtx && activeSelectCtx.menu === menu) {
        menu.classList.add("open");
        const activeBtn = menu.querySelector(".ui-select-opt.selected");
        if (activeBtn) activeBtn.scrollIntoView({ block: "nearest" });
      }
    });
  };

  trigger.addEventListener("click", (ev) => {
    ev.stopPropagation();
    openMenu();
  });
  trigger.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp" || ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      openMenu();
      requestAnimationFrame(() => {
        const menu = activeSelectCtx && activeSelectCtx.menu;
        if (!menu) return;
        const target = menu.querySelector(".ui-select-opt.selected") || menu.querySelector(".ui-select-opt");
        if (target) target.focus({ preventScroll: true });
      });
    }
  });
  select.addEventListener("change", syncLabel);
  wrap._syncLabel = syncLabel;
  return wrap;
}

document.addEventListener("pointerdown", (event) => {
  if (!activeSelectCtx) return;
  const t = event.target;
  if (activeSelectCtx.wrap.contains(t) || activeSelectCtx.menu.contains(t)) return;
  closeActiveSelect(false);
});
window.addEventListener("resize", () => closeActiveSelect(false));
document.addEventListener(
  "scroll",
  (event) => {
    if (!activeSelectCtx) return;
    if (activeSelectCtx.menu && activeSelectCtx.menu.contains(event.target)) return;
    closeActiveSelect(false);
  },
  true,
);

/* ------------------------------------------------------------ 设置面板 */
const cfgState = {
  fields: [],
  values: {},
  providers: [],
  chatProviders: [],
  defaultChatProvider: "",
  vectorSummary: null,
  embedding: null,
  recordTargets: { users: [], groups: [] },
  vecPollTimer: null,
  wasRebuilding: false,
  activeTab: "",
};

// 纯勾选开关（没有下拉/角色）—— 这类统一排到每栏最后。
function isToggleField(field) {
  return field.type === "bool" && !field.role && !Array.isArray(field.options);
}

function cfgField(field, value) {
  if (field.type === "preset") {
    const box = el("div", "field wide-field");
    const row = el("div", "seg seg-slide learning-mode");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", field.label);
    const hint = el("em");
    hint.setAttribute("aria-live", "polite");
    const title = el("span", "f-title", field.label);
    title.append(hint);
    const keys = Object.keys(field.presets[0][2]);
    const inputs = keys.map(key => {
      const input = document.createElement("input");
      input.type = "hidden";
      input.dataset.key = key;
      input.dataset.type = "float";
      input.value = cfgState.values[key];
      box.append(input);
      return input;
    });
    function choose(index) {
      const [, text, values] = field.presets[index];
      inputs.forEach(input => input.value = values[input.dataset.key]);
      hint.textContent = text;
      Array.from(row.children).forEach((button,i) => {
        button.classList.toggle("on", i === index);
        button.setAttribute("aria-pressed", String(i === index));
      });
      row.style.setProperty("--choice", index);
    }
    field.presets.forEach(([label], i) => {
      const button = el("button", "", label);
      button.type = "button";
      button.addEventListener("click", () => choose(i));
      row.append(button);
    });
    const selected = field.presets.findIndex(([, , values]) => keys.every(k => Number(cfgState.values[k]) === values[k]));
    if (selected >= 0) choose(selected);
    else {
      row.classList.add("custom");
      hint.textContent = "已保留原有自定义设置，选择档位后替换。";
      row.addEventListener("click", e => { if (e.target.closest("button")) row.classList.remove("custom"); });
    }
    box.append(title, row);
    return box;
  }
  const options = Array.isArray(field.options) ? field.options : null;
  const isSelectField = Boolean(options || field.role === "embedding-provider" || field.role === "chat-provider");
  const label = el(isSelectField ? "div" : "label", "field");
  const title = el("span", "f-title", field.label || field.key);
  if (field.hint) title.append(el("em", "", field.hint));
  // 开关行自己拼标题，避免 title 和开关挤成两行
  if (!isToggleField(field)) label.append(title);

  // 长字段（Base URL、QQ 号等）独占一整行，别挤在半格里
  if (field.wide && !isToggleField(field)) label.classList.add("wide-field");

  const mountSelect = (select) => {
    select.setAttribute("aria-label", field.label || field.key);
    const wrapped = enhanceSelect(select);
    label.append(wrapped);
    title.style.cursor = "pointer";
    title.addEventListener("click", () => {
      const btn = wrapped.querySelector(".ui-select-trigger");
      if (btn) btn.click();
    });
    return label;
  };

  // ① 显式下拉（带 options）
  if (options) {
    const select = document.createElement("select");
    select.className = "emb-select";
    select.dataset.key = field.key;
    select.dataset.type = field.type === "bool" ? "bool" : "text";
    for (const opt of options) {
      const option = document.createElement("option");
      option.value = String(opt.value === undefined ? "" : opt.value);
      option.textContent = String(opt.label === undefined ? opt.value : opt.label);
      select.append(option);
    }
    select.value = String(value === undefined || value === null ? "" : value);
    select.addEventListener("change", syncConditionals);
    return mountSelect(select);
  }

  // ② 平台向量模型下拉（不选则跟随默认）
  if (field.role === "embedding-provider") {
    const select = document.createElement("select");
    select.className = "emb-select";
    select.dataset.key = field.key;
    select.dataset.type = "text";
    const addOption = (optionValue, text) => {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = text;
      select.append(option);
    };
    const defaultEmbLabel = cfgState.defaultEmbeddingProvider || (cfgState.providers[0] && cfgState.providers[0].label) || "";
    addOption(
      "",
      defaultEmbLabel
        ? `跟随 大肥鱼小窝默认（${defaultEmbLabel}）`
        : "跟随 大肥鱼小窝默认（未检测到可用向量服务）",
    );
    for (const prov of cfgState.providers) addOption(prov.id, prov.label);
    const current = String(value || "");
    select.value = cfgState.providers.some((p) => p.id === current) ? current : "";
    select.addEventListener("change", () => {
      const prov = select.value
        ? cfgState.providers.find((p) => p.id === select.value)
        : cfgState.providers[0];
      const dimField = document.querySelector('[data-key="emb_dim"]');
      if (dimField && prov && prov.dim) dimField.value = String(prov.dim);
      syncConditionals();
    });
    return mountSelect(select);
  }

  // ③ 提炼模型下拉（不选则跟随默认）
  if (field.role === "chat-provider") {
    const select = document.createElement("select");
    select.className = "emb-select";
    select.dataset.key = field.key;
    select.dataset.type = "text";
    const addOption = (optionValue, text) => {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = text;
      select.append(option);
    };
    const defaultChat = cfgState.defaultChatProvider;
    addOption(
      "",
      defaultChat
        ? `跟随默认（${defaultChat}）`
        : cfgState.chatProviders.length
          ? "跟随 大肥鱼小窝陪伴模型 / DSH 默认"
          : "跟随默认（未检测到对话模型）",
    );
    for (const prov of cfgState.chatProviders) addOption(prov.id, prov.label);
    const current = String(value || "");
    select.value = cfgState.chatProviders.some((p) => p.id === current) ? current : "";
    select.addEventListener("change", syncConditionals);
    return mountSelect(select);
  }

  // ④ 布尔 → 滑动开关（标签在左、开关在右）
  if (field.type === "bool") {
    label.classList.add("switch");
    const text = el("span", "switch-text");
    text.append(el("span", "switch-name", field.label || field.key));
    if (field.hint) text.append(el("em", "", field.hint));
    const ctl = el("span", "ctl");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = Boolean(value);
    box.dataset.key = field.key;
    box.dataset.type = "bool";
    const track = el("span", "track");
    ctl.append(box, track);
    label.append(text, ctl);
    return label;
  }

  // ⑤ 指定 QQ / 群聊勾选列表（同步到底层逗号分隔的 hidden input）
  if (field.role === "id-list" && (field.key === "guide_record_user_ids" || field.key === "guide_record_group_ids")) {
    return buildIdChecklistField(field, value);
  }

  // ⑥ 普通输入
  const input = document.createElement("input");
  input.dataset.key = field.key;
  input.dataset.type = field.type || "text";
  if (field.role) input.dataset.role = field.role;
  if (field.type === "password") {
    input.type = "password";
    input.autocomplete = "new-password";
  } else if (field.type === "int" || field.type === "float") {
    input.type = "number";
    input.step = field.type === "float" ? "0.01" : "1";
    if (field.min !== undefined) input.min = String(field.min);
    if (field.max !== undefined) input.max = String(field.max);
  } else {
    input.type = "text";
  }
  if (field.placeholder) input.placeholder = field.placeholder;
  input.value = value === undefined || value === null ? "" : String(value);
  if (field.wide) input.classList.add("wide");
  label.append(input);
  if (field.role === "id-list") {
    const errEl = el("span", "field-err hidden");
    errEl.setAttribute("aria-live", "polite");
    label.append(errEl);
    input.addEventListener("input", () => checkIdListField(input));
    input.addEventListener("blur", () => checkIdListField(input));
  }
  return label;
}

const targetPickerState = {
  kind: "users",
  query: "",
  onlySelected: false,
  draft: { users: new Set(), groups: new Set() },
  catalog: { users: [], groups: [] },
  pinnedOrder: { users: new Map(), groups: new Map() },
  controllers: { users: null, groups: null },
};

function parseIdTokens(raw) {
  return String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[0-9]+$/.test(s));
}

function getTargetCatalog(kind) {
  const src = (cfgState.recordTargets && cfgState.recordTargets[kind]) || [];
  const seen = new Set();
  const out = [];
  for (const item of src) {
    const id = String(item?.id || "").trim();
    if (!/^[0-9]+$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: String(item?.name || "").trim(),
      isOwner: Boolean(item?.isOwner),
      inConfig: Boolean(item?.inConfig),
    });
  }
  return out;
}

function buildIdChecklistField(field, value) {
  const kind = field.key === "guide_record_group_ids" ? "groups" : "users";
  const isGroup = kind === "groups";
  const selected = new Set(parseIdTokens(value));

  const box = el("div", "field id-summary-card");
  const hiddenInput = document.createElement("input");
  hiddenInput.type = "hidden";
  hiddenInput.dataset.key = field.key;
  hiddenInput.dataset.type = "text";
  hiddenInput.dataset.role = "id-list";

  const head = el("div", "id-summary-head");
  const titleWrap = el("div", "id-check-title-wrap");
  titleWrap.append(el("span", "id-check-title", field.label || field.key));
  const countBadge = el("span", "id-check-count");
  titleWrap.append(countBadge);
  const pickBtn = el("button", "id-summary-pick-btn", "选择 ›");
  pickBtn.type = "button";
  pickBtn.title = isGroup ? "打开群聊选择器" : "打开好友选择器";
  head.append(titleWrap, pickBtn);

  const chipsEl = el("div", "id-chip-list");
  const MAX_VISIBLE_CHIPS = 5;

  const renderSummary = () => {
    const catalog = getTargetCatalog(kind);
    const metaById = new Map(catalog.map((it) => [it.id, it]));
    const orderedIds = [];
    for (const it of catalog) {
      if (selected.has(it.id)) orderedIds.push(it.id);
    }
    for (const id of selected) {
      if (!metaById.has(id)) orderedIds.push(id);
    }
    hiddenInput.value = orderedIds.join(",");
    countBadge.textContent = catalog.length ? `已选 ${orderedIds.length}/${catalog.length}` : `已选 ${orderedIds.length}`;

    chipsEl.innerHTML = "";
    if (!orderedIds.length) {
      const emptyBtn = el(
        "button",
        "id-chip-empty",
        isGroup ? "暂未选择群聊，点击「选择」勾选" : "暂未选择好友，点击「选择」勾选",
      );
      emptyBtn.type = "button";
      emptyBtn.addEventListener("click", () => openTargetPicker(kind));
      chipsEl.append(emptyBtn);
      return;
    }

    const shown = orderedIds.slice(0, MAX_VISIBLE_CHIPS);
    for (const id of shown) {
      const meta = metaById.get(id);
      const chip = el("span", "id-chip");
      const nameText = (meta && meta.name) || (isGroup ? `群 ${id}` : id);
      chip.title = meta && meta.name ? `${meta.name} (${id})` : id;
      chip.append(el("span", "id-chip-text", nameText));
      if (meta && meta.isOwner) chip.append(el("span", "id-chip-tag", "主人"));
      const rm = el("button", "id-chip-rm", "×");
      rm.type = "button";
      rm.title = `移除 ${nameText}`;
      rm.setAttribute("aria-label", `移除 ${nameText}`);
      rm.addEventListener("click", (ev) => {
        ev.stopPropagation();
        selected.delete(id);
        renderSummary();
      });
      chip.append(rm);
      chipsEl.append(chip);
    }

    const extra = orderedIds.length - shown.length;
    if (extra > 0) {
      const more = el("button", "id-chip id-chip-more", `+${extra} 项`);
      more.type = "button";
      more.title = "查看并管理全部已选对象";
      more.addEventListener("click", () => openTargetPicker(kind));
      chipsEl.append(more);
    }
  };

  pickBtn.addEventListener("click", () => openTargetPicker(kind));

  targetPickerState.controllers[kind] = {
    getSelected: () => new Set(selected),
    setSelected: (nextSet) => {
      selected.clear();
      for (const id of nextSet) selected.add(id);
      renderSummary();
    },
  };

  renderSummary();
  box.append(hiddenInput, head, chipsEl);
  return box;
}

function snapshotTargetOrder(kind) {
  const list = targetPickerState.catalog[kind] || [];
  const draftSet = targetPickerState.draft[kind];
  const order = new Map();
  const sorted = [...list].sort(
    (a, b) =>
      Number(draftSet.has(b.id)) - Number(draftSet.has(a.id)) ||
      Number(b.isOwner) - Number(a.isOwner) ||
      Number(b.inConfig) - Number(a.inConfig) ||
      a.id.localeCompare(b.id),
  );
  sorted.forEach((it, idx) => order.set(it.id, idx));
  targetPickerState.pinnedOrder[kind] = order;
}

function getFilteredTargetItems(kind) {
  const list = targetPickerState.catalog[kind] || [];
  const draftSet = targetPickerState.draft[kind];
  const q = targetPickerState.query.trim().toLowerCase();
  const order = targetPickerState.pinnedOrder[kind] || new Map();
  return list
    .filter((it) => {
      if (targetPickerState.onlySelected && !draftSet.has(it.id)) return false;
      if (!q) return true;
      return it.id.includes(q) || (it.name && it.name.toLowerCase().includes(q));
    })
    .sort((a, b) => (order.get(a.id) ?? 999999) - (order.get(b.id) ?? 999999));
}

function renderTargetPicker() {
  const kind = targetPickerState.kind;
  const isGroup = kind === "groups";
  const uSel = targetPickerState.draft.users.size;
  const uTot = targetPickerState.catalog.users.length;
  const gSel = targetPickerState.draft.groups.size;
  const gTot = targetPickerState.catalog.groups.length;

  $("tp-count-users").textContent = `${uSel}/${uTot}`;
  $("tp-count-groups").textContent = `${gSel}/${gTot}`;
  $("tp-sub").textContent = `已选 ${uSel} 位好友 · ${gSel} 个群聊`;
  $("tp-foot-summary").textContent = `共选 ${uSel} 位好友、${gSel} 个群聊`;

  for (const btn of $("tp-tabs").querySelectorAll("button[data-kind]")) {
    const on = btn.dataset.kind === kind;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
  }
  const onlyBtn = $("tp-only-selected");
  onlyBtn.classList.toggle("on", targetPickerState.onlySelected);
  onlyBtn.setAttribute("aria-pressed", targetPickerState.onlySelected ? "true" : "false");
  $("tp-add-input").placeholder = isGroup ? "输入纯数字群聊号后回车" : "输入纯数字 QQ 号后回车";

  const body = $("tp-body");
  body.innerHTML = "";
  const items = getFilteredTargetItems(kind);
  const draftSet = targetPickerState.draft[kind];

  if (!items.length) {
    const msg = targetPickerState.query
      ? `没有匹配「${targetPickerState.query}」的${isGroup ? "群聊" : "好友"}`
      : targetPickerState.onlySelected
        ? `当前没有已选的${isGroup ? "群聊" : "好友"}`
        : `暂无${isGroup ? "群聊" : "好友"}记录，可点上方「＋ 手动添加号码」`;
    body.append(el("div", "tp-empty", msg));
    return;
  }

  const grid = el("div", "tp-grid");
  for (const item of items) {
    const checked = draftSet.has(item.id);
    const row = el("label", "id-check-item" + (checked ? " checked" : ""));
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = checked;

    const checkBox = el("span", "id-check-box");
    const checkSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    checkSvg.setAttribute("viewBox", "0 0 16 16");
    checkSvg.setAttribute("width", "12");
    checkSvg.setAttribute("height", "12");
    checkSvg.setAttribute("aria-hidden", "true");
    const cp = document.createElementNS("http://www.w3.org/2000/svg", "path");
    cp.setAttribute("d", "M3.2 8.4l3.1 3.1 6.5-6.8");
    checkSvg.append(cp);
    checkBox.append(checkSvg);

    const info = el("span", "id-check-info");
    const primary = el("span", "id-check-name");
    primary.append(el("span", "id-check-name-text", item.name || (isGroup ? `群 ${item.id}` : `QQ ${item.id}`)));
    if (item.isOwner) primary.append(el("span", "id-check-tag", "主人"));
    const sub = el("span", "id-check-id", item.id);
    info.append(primary, sub);

    cb.addEventListener("change", () => {
      if (cb.checked) draftSet.add(item.id);
      else draftSet.delete(item.id);
      row.classList.toggle("checked", cb.checked);
      if (targetPickerState.onlySelected && !cb.checked) {
        renderTargetPicker();
      } else {
        const uS = targetPickerState.draft.users.size;
        const gS = targetPickerState.draft.groups.size;
        $("tp-count-users").textContent = `${uS}/${targetPickerState.catalog.users.length}`;
        $("tp-count-groups").textContent = `${gS}/${targetPickerState.catalog.groups.length}`;
        $("tp-sub").textContent = `已选 ${uS} 位好友 · ${gS} 个群聊`;
        $("tp-foot-summary").textContent = `共选 ${uS} 位好友、${gS} 个群聊`;
      }
    });

    row.append(cb, checkBox, info);
    grid.append(row);
  }
  body.append(grid);
}

function openTargetPicker(initialKind = "users") {
  closeActiveSelect(false);
  targetPickerState.kind = initialKind === "groups" ? "groups" : "users";
  targetPickerState.query = "";
  targetPickerState.onlySelected = false;

  for (const k of ["users", "groups"]) {
    const ctrl = targetPickerState.controllers[k];
    const sel = ctrl ? ctrl.getSelected() : new Set();
    targetPickerState.draft[k] = sel;
    const cat = getTargetCatalog(k);
    const seen = new Set(cat.map((it) => it.id));
    for (const id of sel) {
      if (!seen.has(id)) {
        seen.add(id);
        cat.push({ id, name: "", isOwner: false, inConfig: false });
      }
    }
    targetPickerState.catalog[k] = cat;
    snapshotTargetOrder(k);
  }

  $("tp-search").value = "";
  $("tp-add-input").value = "";
  $("tp-add-bar").classList.add("hidden");
  $("tp-add-err").classList.add("hidden");
  renderTargetPicker();
  $("target-picker-mask").classList.remove("hidden");
  if (typeof window.__QQ_FISH_SYNC_MODAL__ === "function") {
    window.__QQ_FISH_SYNC_MODAL__();
  }
}

function closeTargetPicker() {
  $("target-picker-mask").classList.add("hidden");
  $("tp-add-bar").classList.add("hidden");
  $("tp-add-err").classList.add("hidden");
  if (typeof window.__QQ_FISH_SYNC_MODAL__ === "function") {
    window.__QQ_FISH_SYNC_MODAL__();
  }
}

function commitTargetPicker() {
  if (!cfgState.recordTargets) cfgState.recordTargets = { users: [], groups: [] };
  for (const k of ["users", "groups"]) {
    cfgState.recordTargets[k] = targetPickerState.catalog[k];
    const ctrl = targetPickerState.controllers[k];
    if (ctrl) ctrl.setSelected(targetPickerState.draft[k]);
  }
  closeTargetPicker();
}

function addManualTargetInPicker() {
  const input = $("tp-add-input");
  const errEl = $("tp-add-err");
  const raw = String(input.value || "").trim();
  if (!raw) {
    errEl.classList.add("hidden");
    return;
  }
  if (!/^[0-9]+$/.test(raw)) {
    errEl.textContent = "只能输入纯数字号码";
    errEl.classList.remove("hidden");
    return;
  }
  errEl.classList.add("hidden");
  const k = targetPickerState.kind;
  const cat = targetPickerState.catalog[k];
  if (!cat.some((it) => it.id === raw)) {
    cat.unshift({ id: raw, name: "", isOwner: false, inConfig: false });
  }
  targetPickerState.draft[k].add(raw);
  snapshotTargetOrder(k);
  input.value = "";
  $("tp-add-bar").classList.add("hidden");
  renderTargetPicker();
}

function validateIdList(raw) {
  const text = raw === undefined || raw === null ? "" : String(raw);
  if (text === "") return "";
  const reasons = [];
  if (/\s/.test(text)) reasons.push("不能包含空格或换行");
  if (text.includes("，")) reasons.push("请使用英文逗号 ,（不要用中文逗号 ，）");
  if (/[、；;|/]/.test(text)) reasons.push("只允许使用英文逗号 , 分隔");
  if (text.startsWith(",") || text.endsWith(",")) reasons.push("开头或结尾不能有多余逗号");
  if (text.includes(",,")) reasons.push("存在连续逗号（空项）");
  const tokens = text.split(/[,，、；;|/\s]+/).filter(Boolean);
  const bad = tokens.filter((t) => !/^[0-9]+$/.test(t));
  if (bad.length) reasons.push(`号码必须为纯半角数字（无效项：${bad.slice(0, 3).join("、")}）`);
  const seen = new Set();
  const dups = [];
  for (const t of tokens) {
    if (/^[0-9]+$/.test(t)) {
      if (seen.has(t) && !dups.includes(t)) dups.push(t);
      seen.add(t);
    }
  }
  if (dups.length) reasons.push(`存在重复号码（${dups.slice(0, 3).join("、")}）`);
  if (!reasons.length && !/^[0-9]+(?:,[0-9]+)*$/.test(text)) {
    reasons.push("格式不符合英文逗号分隔的纯数字规范");
  }
  return reasons.length ? `格式错误：${reasons.join("；")}。规范示例：123456,789012` : "";
}

function checkIdListField(input) {
  const field = input.closest(".field");
  const errEl = field ? field.querySelector(".field-err") : null;
  const err = validateIdList(input.value);
  input.classList.toggle("invalid", Boolean(err));
  input.setAttribute("aria-invalid", err ? "true" : "false");
  if (errEl) {
    errEl.textContent = err;
    errEl.classList.toggle("hidden", !err);
  }
  return err;
}

function syncVectorCollapse(instant = false) {
  const collapse = $("cfg-vec-collapse");
  if (!collapse) return;
  const key = ACTIVE_MODULE === "cards" ? "cards_emb_enabled" : "guide_emb_enabled";
  const ctrl =
    $("cfg-body")?.querySelector(`[data-key="${key}"]`) ||
    $("cfg-body")?.querySelector('[data-key="guide_emb_enabled"], [data-key="cards_emb_enabled"]');
  if (!ctrl) return;
  const isKeyword = ctrl.tagName === "SELECT" ? ctrl.value === "false" : !ctrl.checked;
  ctrl.closest(".field")?.toggleAttribute("data-vector-hint", isKeyword && cfgState.vectorSummary?.missing > 0);
  if (instant) {
    collapse.classList.add("no-anim");
    collapse.classList.toggle("is-collapsed", isKeyword);
    collapse.setAttribute("aria-hidden", isKeyword ? "true" : "false");
    requestAnimationFrame(() => collapse.classList.remove("no-anim"));
  } else {
    collapse.classList.toggle("is-collapsed", isKeyword);
    collapse.setAttribute("aria-hidden", isKeyword ? "true" : "false");
  }
}

function syncConditionals(instant = false) {
  const isInstant = instant === true;
  for (const node of $("cfg-body").querySelectorAll("[data-show-key]")) {
    const key = node.dataset.showKey;
    const want = node.dataset.showVal;
    const control = $("cfg-body").querySelector(`[data-key="${key}"]`);
    let current = control ? String(control.value ?? "") : "";
    if (current === "__none__") current = "";
    const shouldHide = current !== want;
    if (node.classList.contains("cfg-cond-collapse")) {
      if (isInstant) {
        node.classList.add("no-anim");
        node.classList.toggle("is-collapsed", shouldHide);
        node.setAttribute("aria-hidden", shouldHide ? "true" : "false");
        requestAnimationFrame(() => node.classList.remove("no-anim"));
      } else {
        node.classList.toggle("is-collapsed", shouldHide);
        node.setAttribute("aria-hidden", shouldHide ? "true" : "false");
      }
    } else {
      node.classList.toggle("hidden", shouldHide);
    }
  }
  syncVectorCollapse(isInstant);
}

function stopVecPoll() {
  if (cfgState.vecPollTimer) {
    clearTimeout(cfgState.vecPollTimer);
    cfgState.vecPollTimer = null;
  }
}

function activeModuleParam() {
  return ACTIVE_MODULE === "guide" || ACTIVE_MODULE === "cards" ? ACTIVE_MODULE : "all";
}

function renderVectorCard(box, vs, emb) {
  if (!box) return;
  box.innerHTML = "";
  const summary = vs || {};
  const unit = summary.unit || (ACTIVE_MODULE === "cards" ? "张" : "条");
  const total = Number(summary.total || 0);
  const configured = Number(summary.configured || 0);
  const missing = Number(summary.missing || 0);
  const job = summary.job || {};
  const modelText = summary.model_label || (emb && emb.model) || "未配置";

  const head = el("div", "cfg-vec-head");
  head.append(el("h3", "", "向量配置"));
  const testBtn = el("button", "ghost", "测试向量");
  testBtn.type = "button";
  testBtn.addEventListener("click", (event) => testEmbedding(event));
  head.append(testBtn);
  box.append(head);

  const grid = el("div", "cfg-vec-grid");

  // 左侧：已配置向量
  const configuredCell = el("div", "cfg-vec-item");
  const configuredLabel = el("div", "cfg-vec-label");
  configuredLabel.append(el("span", "", "已配置向量"), el("span", "cfg-vec-subtag", `共 ${total} ${unit}`));
  const configuredVal = el("div", "cfg-vec-val" + (missing === 0 && total > 0 ? " is-ok" : ""));
  configuredVal.append(el("span", "", String(configured)), el("span", "cfg-vec-unit", unit));
  configuredCell.append(configuredLabel, configuredVal);
  grid.append(configuredCell);

  // 中间：缺失的向量（可点击触发重构向量确认弹窗）
  const missingBtn = document.createElement("button");
  missingBtn.type = "button";
  missingBtn.className = "cfg-vec-item cfg-vec-action";
  missingBtn.title = missing > 0 ? "点击重构缺失向量" : "查看向量状态";
  const missingLabel = el("div", "cfg-vec-label");
  missingLabel.append(el("span", "", "缺失的向量"));
  const cta = el("span", "cfg-vec-action-cta" + (missing === 0 && !job.active ? " is-done" : ""));
  if (job.active) {
    cta.textContent = "重构中…";
  } else if (missing > 0) {
    cta.textContent = "点击重构";
  } else {
    cta.textContent = "已齐备";
  }
  missingLabel.append(cta);
  const missingVal = el("div", "cfg-vec-val" + (missing > 0 ? " is-missing" : " is-ok"));
  missingVal.append(el("span", "", String(missing)), el("span", "cfg-vec-unit", unit));
  missingBtn.append(missingLabel, missingVal);
  missingBtn.addEventListener("click", () => openVecRebuildDialog());
  grid.append(missingBtn);

  // 右侧：向量模型（继承表情模块，点击确认后跳转至表情页面的「语义与向量」）
  const modelBtn = document.createElement("button");
  modelBtn.type = "button";
  modelBtn.className = "cfg-vec-item cfg-vec-action";
  modelBtn.title = "点击跳转至表情页面管理向量模型";
  const modelLabelRow = el("div", "cfg-vec-label");
  modelLabelRow.append(el("span", "", "向量模型"), el("span", "cfg-vec-action-cta", "继承表情模块 ›"));
  const modelVal = el("div", "cfg-vec-model" + (summary.provider === "off" ? " is-off" : ""), modelText);
  modelVal.title = modelText;
  modelBtn.append(modelLabelRow, modelVal);
  modelBtn.addEventListener("click", () => askJumpToStickersVector());
  grid.append(modelBtn);

  box.append(grid);

  if (job.active) {
    const jobTotal = Math.max(1, Number(job.total || missing || 1));
    const jobDone = Math.min(jobTotal, Math.max(0, Number(job.done || 0)));
    const pct = Math.min(100, Math.round((jobDone / jobTotal) * 100));
    const prog = el("div", "cfg-vec-progress");
    const row = el("div", "cfg-vec-progress-row");
    row.append(
      el("b", "", "正在后台重构向量"),
      el("span", "", `已处理 ${jobDone} / ${jobTotal} ${unit} · 固定 5 ${unit}/批`),
    );
    const bar = el("div", "cfg-vec-bar");
    const fill = el("span");
    fill.style.width = `${pct}%`;
    bar.append(fill);
    prog.append(row, bar);
    box.append(prog);
  }

  const errMsg = (!job.active && job.error) || (emb && emb.last_error) || "";
  if (errMsg) {
    box.append(el("div", "cfg-warn", "上次向量错误：" + errMsg));
  }
  updateVecTabBadge(summary);
}

function vectorHints(count) {
  const missing = Number(count) > 0;
  for (const node of [$("cfg-btn"),$("cfg-tabs")?.querySelector('button[data-tab="vector"]'),
    $("cfg-vec-card")?.querySelector(".cfg-vec-action")]) {
    node?.toggleAttribute("data-vector-hint", missing);
  }
  $("cfg-body")?.querySelector('[data-key="guide_emb_enabled"],[data-key="cards_emb_enabled"]')?.closest(".field")
    ?.toggleAttribute("data-vector-hint", missing && $("cfg-vec-collapse")?.classList.contains("is-collapsed"));
}
function updateVecTabBadge(vs) {
  vectorHints(vs?.missing);
  if (parent !== window && vs && Number.isFinite(vs.missing))
    parent.postMessage({type:"fish-vector-summary",module:ACTIVE_MODULE,missing:vs.missing},location.origin);
}
window.addEventListener("message", ev => {
  if (ev.source !== parent || ev.origin !== location.origin || ev.data?.type !== "fish-vector-count" || ev.data.module !== ACTIVE_MODULE) return;
  const count = ev.data.missing;
  vectorHints(count);
  if (!$("cfg-mask").classList.contains("hidden") && cfgState.vectorSummary && cfgState.vectorSummary.missing !== count && !cfgState.wasRebuilding)
    scheduleVecPoll();
});

function scheduleVecPoll() {
  stopVecPoll();
  if ($("cfg-mask").classList.contains("hidden")) return;
  cfgState.vecPollTimer = setTimeout(pollVecStatus, 1000);
}

async function pollVecStatus() {
  cfgState.vecPollTimer = null;
  if ($("cfg-mask").classList.contains("hidden")) return;
  try {
    const payload = await bridge.apiGet("embedding/status", { module: activeModuleParam() });
    if ($("cfg-mask").classList.contains("hidden")) return;
    if (payload && payload.vector_summary) {
      const prevActive = cfgState.wasRebuilding;
      cfgState.vectorSummary = payload.vector_summary;
      cfgState.embedding = payload.embedding || cfgState.embedding;
      renderVectorCard($("cfg-vec-card"), cfgState.vectorSummary, cfgState.embedding);
      if (!$("vec-rebuild-mask").classList.contains("hidden")) {
        renderVecRebuildDialog(cfgState.vectorSummary);
      }
      const nowActive = Boolean(payload.vector_summary.job && payload.vector_summary.job.active);
      cfgState.wasRebuilding = nowActive;
      if (nowActive) {
        scheduleVecPoll();
      } else if (prevActive) {
        const job = payload.vector_summary.job || {};
        const unit = payload.vector_summary.unit || "条";
        if (job.error) {
          toast(`向量重构中断：${job.error}`, true);
        } else {
          toast(`向量重构完成：已写入 ${job.saved || 0} ${unit}`);
        }
      }
    }
  } catch {
    if (cfgState.wasRebuilding && !$("cfg-mask").classList.contains("hidden")) {
      scheduleVecPoll();
    }
  }
}

function renderVecRebuildDialog(vs) {
  const summary = vs || cfgState.vectorSummary || {};
  const unit = summary.unit || (ACTIVE_MODULE === "cards" ? "张" : "条");
  const itemLabel = summary.item_label || (ACTIVE_MODULE === "cards" ? "说话卡" : "观察笔记");
  const missing = Number(summary.missing || 0);
  const job = summary.job || {};
  const modelText = summary.model_label || "未配置";

  $("vec-rebuild-title").textContent = "是否调用向量模型重构向量";
  $("vec-rebuild-sub").textContent =
    ACTIVE_MODULE === "cards"
      ? "为缺少向量的说话卡建立语义索引，用于聊天时语义匹配"
      : "为缺少向量的观察笔记建立语义索引，用于聊天时语义召回";
  $("vec-rebuild-err").textContent = "";

  const body = $("vec-rebuild-body");
  body.innerHTML = "";

  const meta = el("div", "vec-meta");
  const rowCount = el("div", "vec-meta-row");
  rowCount.append(
    el("span", "", "待处理数量"),
    el("span", "vec-pill " + (missing > 0 ? "accent" : "ok"), `${missing} ${unit}缺向量`),
  );
  const rowModel = el("div", "vec-meta-row");
  const modelStrong = el("strong", "", modelText);
  modelStrong.title = modelText;
  rowModel.append(el("span", "", "当前向量模型"), modelStrong);
  const rowBatch = el("div", "vec-meta-row");
  rowBatch.append(el("span", "", "单批次数量"), el("span", "vec-pill muted", `固定 5 ${unit} / 批`));
  meta.append(rowCount, rowModel, rowBatch);
  body.append(meta);

  let canStart = false;
  if (summary.provider === "off") {
    body.append(
      el(
        "div",
        "vec-warn",
        "当前已暂停向量功能，请先前往 大肥鱼小窝「表情 → 语义与向量」启用本机 BGE 或配置向量 API。",
      ),
    );
  } else if (summary.module_enabled === false) {
    body.append(
      el(
        "div",
        "vec-warn",
        ACTIVE_MODULE === "cards"
          ? "当前模块已选为「关键词检索」，请先在「向量服务」中将「选卡方式」切为「向量检索」并保存后再重构向量。"
          : "当前模块已选为「关键词检索」，请先在「向量服务」中将「召回方式」切为「向量检索」并保存后再重构向量。",
      ),
    );
  } else if (job.active) {
    const jobTotal = Number(job.total || missing || 0);
    const jobDone = Number(job.done || 0);
    body.append(
      el(
        "div",
        "vec-warn",
        `当前已有后台向量重构任务正在运行（已处理 ${jobDone} / ${jobTotal} ${unit}），请等待完成后再启动。`,
      ),
    );
  } else if (missing === 0) {
    body.append(el("p", "vec-note", `当前所有${itemLabel}均已建立向量，无需重构。`));
  } else {
    canStart = true;
    body.append(
      el(
        "p",
        "vec-note",
        `确认后将按每批固定 5 ${unit}在后台调用向量模型重构缺失向量，关闭弹窗或切换页面不影响处理进度。`,
      ),
    );
  }

  $("vec-rebuild-cancel").textContent = canStart ? "取消" : "关闭";
  const okBtn = $("vec-rebuild-ok");
  okBtn.classList.toggle("hidden", !canStart);
  okBtn.disabled = !canStart;
}

async function openVecRebuildDialog() {
  renderVecRebuildDialog(cfgState.vectorSummary);
  $("vec-rebuild-mask").classList.remove("hidden");
  window.__QQ_FISH_SYNC_MODAL__?.();
  try {
    const payload = await bridge.apiGet("embedding/status", { module: activeModuleParam() });
    if (payload && payload.vector_summary) {
      cfgState.vectorSummary = payload.vector_summary;
      cfgState.embedding = payload.embedding || cfgState.embedding;
      renderVectorCard($("cfg-vec-card"), cfgState.vectorSummary, cfgState.embedding);
      if (!$("vec-rebuild-mask").classList.contains("hidden")) {
        renderVecRebuildDialog(cfgState.vectorSummary);
      }
    }
  } catch {}
}

function closeVecRebuildDialog() {
  $("vec-rebuild-mask").classList.add("hidden");
  window.__QQ_FISH_SYNC_MODAL__?.();
  $("vec-rebuild-err").textContent = "";
}

async function confirmVecRebuild() {
  const okBtn = $("vec-rebuild-ok");
  okBtn.disabled = true;
  $("vec-rebuild-err").textContent = "";
  try {
    const result = await bridge.apiPost("embedding/rebuild", { module: activeModuleParam() });
    if (result && result.vector_summary) {
      cfgState.vectorSummary = result.vector_summary;
      renderVectorCard($("cfg-vec-card"), cfgState.vectorSummary, cfgState.embedding);
    }
    closeVecRebuildDialog();
    toast((result && result.message) || "已开始调用向量模型重构向量（每批固定 5 条）");
    if (result && result.started) {
      cfgState.wasRebuilding = true;
      scheduleVecPoll();
    }
  } catch (error) {
    $("vec-rebuild-err").textContent = (error && error.message) || "启动向量重构失败";
    okBtn.disabled = false;
  }
}

function buildConfigTabs(fields) {
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const used = new Set();
  const take = (keys) => {
    const out = [];
    for (const k of keys) {
      const f = byKey.get(k);
      if (f && !used.has(k)) {
        used.add(k);
        out.push(f);
      }
    }
    return out;
  };

  if (ACTIVE_MODULE === "guide") {
    const tabs = [
      {
        id: "base",
        label: "基础与总结",
        fields: take([
          "guide_enabled",
          "guide_review_enabled",
          "guide_day_cut_hour",
          "guide_review_hour",
        ]),
        switchesFirst: true,
      },
      {
        id: "scope",
        label: "记录范围",
        fields: take([
          "guide_record_scope",
          "guide_record_targets",
          "guide_record_user_ids",
          "guide_record_group_ids",
        ]),
        nonWideKeys: new Set(["guide_record_targets", "guide_record_user_ids", "guide_record_group_ids"]),
      },
      {
        id: "recall",
        label: "阅读与召回",
        fields: take([
          "guide_max_chars",
          "guide_inject_entries",
          "guide_recall_entries",
          "guide_recall_threshold",
        ]),
      },
      {
        id: "vector",
        label: "向量服务",
        fields: take(["guide_emb_enabled"]),
        hasVectorCard: true,
      },
    ];
    const leftovers = fields.filter((f) => !used.has(f.key));
    if (leftovers.length) {
      tabs[0].fields.push(...leftovers);
    }
    return tabs.filter((t) => t.fields.length || t.hasVectorCard);
  }

  // 课堂或综合模式：同样按设置模块分页，把向量相关归入独立「向量服务」页
  const vectorKeys = new Set(["cards_emb_enabled", "guide_emb_enabled"]);
  const groups = new Map();
  const vecFields = [];
  for (const field of fields) {
    if (vectorKeys.has(field.key)) {
      vecFields.push(field);
      continue;
    }
    const name = field.group || "其他";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(field);
  }
  const tabs = [];
  let idx = 0;
  for (const [label, list] of groups) {
    tabs.push({ id: `grp-${idx++}`, label, fields: list });
  }
  tabs.push({ id: "vector", label: "向量服务", fields: vecFields, hasVectorCard: true });
  return tabs;
}

// Variable-width tabs share the card filter's slider. Measure in scroll content
// coordinates so horizontal scrolling and dialog transforms don't shift it.
function alignConfigSlider() {
  const tabs = $("cfg-tabs");
  const active = tabs.querySelector("button.on");
  if (!active || !active.offsetWidth) return;
  tabs.style.setProperty("--slide-x", active.offsetLeft + "px");
  tabs.style.setProperty("--slide-width", active.offsetWidth + "px");
}
const configTabSizes = new ResizeObserver(alignConfigSlider);
let configHeightMotion;

function setActiveConfigTab(tabId) {
  closeActiveSelect(false);
  const tabsEl = $("cfg-tabs");
  const body = $("cfg-body");
  if (!tabsEl || !body) return;
  const buttons = [...tabsEl.querySelectorAll("button[data-tab]")];
  if (!buttons.length) return;
  const valid = buttons.some((b) => b.dataset.tab === tabId) ? tabId : buttons[0].dataset.tab;
  const dialog = body.closest(".cfg-dialog");
  const previous = tabsEl.querySelector("button.on");
  const animate = previous && previous.dataset.tab !== valid &&
    matchMedia("(prefers-reduced-motion: no-preference)").matches;
  // Sample the in-flight height first so a quick second click continues smoothly.
  const from = animate ? getComputedStyle(dialog).height : null;
  if (!previous || previous.dataset.tab !== valid) configHeightMotion?.cancel();
  cfgState.activeTab = valid;
  for (const btn of buttons) {
    const on = btn.dataset.tab === valid;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
    btn.tabIndex = on ? 0 : -1;
  }
  for (const panel of body.querySelectorAll(".cfg-tab-panel")) {
    panel.classList.toggle("hidden", panel.dataset.tab !== valid);
  }
  alignConfigSlider();
  body.scrollTop = 0;
  if (from) {
    const to = getComputedStyle(dialog).height;
    if (from !== to) {
      configHeightMotion = dialog.animate(
        [{ height: from }, { height: to }],
        { duration: 240, easing: getComputedStyle(dialog).getPropertyValue("--motion-ease").trim() || "ease-out" },
      );
    }
  }
  if (typeof window.__QQ_FISH_SYNC_MODAL__ === "function") {
    window.__QQ_FISH_SYNC_MODAL__();
  }
}

function renderConfig(payload) {
  stopVecPoll();
  cfgState.fields = payload.fields || [];
  cfgState.values = payload.values || {};
  cfgState.providers = payload.providers || [];
  cfgState.defaultEmbeddingProvider = payload.default_embedding_provider || "";
  cfgState.chatProviders = payload.chat_providers || [];
  cfgState.defaultChatProvider = payload.default_chat_provider || "";
  cfgState.embedding = payload.embedding || {};
  cfgState.vectorSummary = payload.vector_summary || null;
  cfgState.recordTargets = payload.record_targets || { users: [], groups: [] };
  cfgState.wasRebuilding = Boolean(
    cfgState.vectorSummary && cfgState.vectorSummary.job && cfgState.vectorSummary.job.active,
  );

  const tabsEl = $("cfg-tabs");
  const body = $("cfg-body");
  body.innerHTML = "";
  configTabSizes.disconnect();
  if (tabsEl) tabsEl.innerHTML = "";

  const tabs = buildConfigTabs(cfgState.fields);
  const bindCondition = (node, field) => {
    if (field.show_when && field.show_when.key) {
      node.dataset.showKey = String(field.show_when.key);
      node.dataset.showVal = String(field.show_when.value ?? "");
    }
    return node;
  };

  for (const tab of tabs) {
    if (tabsEl) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cfg-tab-btn";
      btn.role = "tab";
      btn.dataset.tab = tab.id;
      btn.textContent = tab.label;
      btn.addEventListener("click", () => setActiveConfigTab(tab.id));
      tabsEl.append(btn);
      configTabSizes.observe(btn);
    }

    const panel = el("div", "cfg-tab-panel");
    panel.dataset.tab = tab.id;
    panel.role = "tabpanel";

    if (tab.hasVectorCard) {
      const collapse = el("div", "cfg-vec-collapse");
      collapse.id = "cfg-vec-collapse";
      const inner = el("div", "cfg-vec-collapse-inner");
      const vecBox = el("div", "cfg-vec-card");
      vecBox.id = "cfg-vec-card";
      renderVectorCard(vecBox, cfgState.vectorSummary, cfgState.embedding);
      inner.append(vecBox);
      collapse.append(inner);
      panel.append(collapse);
    }

    const toggles = tab.fields.filter((f) => isToggleField(f));
    const plains = tab.fields.filter((f) => !isToggleField(f));

    const buildSwitches = () => {
      if (!toggles.length) return null;
      const list = el("div", "cfg-switches" + (toggles.length === 1 ? " single" : ""));
      for (const field of toggles) {
        list.append(bindCondition(cfgField(field, cfgState.values[field.key]), field));
      }
      return list;
    };

    const buildPlains = () => {
      const frag = document.createDocumentFragment();
      if (plains.length) {
        const normalPlains = plains.filter((f) => !(f.show_when && f.show_when.key));
        const condGroups = new Map();
        for (const f of plains) {
          if (!(f.show_when && f.show_when.key)) continue;
          const ck = `${f.show_when.key}\0${f.show_when.value ?? ""}`;
          if (!condGroups.has(ck)) condGroups.set(ck, { show_when: f.show_when, list: [] });
          condGroups.get(ck).list.push(f);
        }
        if (normalPlains.length) {
          const grid = el("div", "cfg-grid");
          for (const field of normalPlains) {
            const effField =
              tab.nonWideKeys && tab.nonWideKeys.has(field.key) ? { ...field, wide: false } : field;
            grid.append(cfgField(effField, cfgState.values[field.key]));
          }
          frag.append(grid);
        }
        for (const group of condGroups.values()) {
          const collapse = el("div", "cfg-cond-collapse");
          collapse.dataset.showKey = String(group.show_when.key);
          collapse.dataset.showVal = String(group.show_when.value ?? "");
          const inner = el("div", "cfg-cond-collapse-inner");
          const grid = el("div", "cfg-grid");
          for (const field of group.list) {
            const effField =
              tab.nonWideKeys && tab.nonWideKeys.has(field.key) ? { ...field, wide: false } : field;
            grid.append(cfgField(effField, cfgState.values[field.key]));
          }
          inner.append(grid);
          collapse.append(inner);
          frag.append(collapse);
        }
      }
      return frag;
    };

    if (tab.switchesFirst) {
      const sw = buildSwitches();
      if (sw) panel.append(sw);
      panel.append(buildPlains());
    } else {
      panel.append(buildPlains());
      const sw = buildSwitches();
      if (sw) panel.append(sw);
    }

    body.append(panel);
  }

  if (tabsEl) {
    tabsEl.classList.toggle("hidden", tabs.length <= 1);
  }
  updateVecTabBadge(cfgState.vectorSummary);
  if (cfgState.wasRebuilding) {
    scheduleVecPoll();
  }
  syncConditionals(true);
  for (const input of body.querySelectorAll('input[data-role="id-list"]')) {
    checkIdListField(input);
  }
  const initialTab = tabs.some((t) => t.id === cfgState.activeTab)
    ? cfgState.activeTab
    : (tabs[0] && tabs[0].id) || "";
  setActiveConfigTab(initialTab);
}

async function openConfig(preferredTab = "") {
  if (typeof preferredTab === "string" && preferredTab) {
    cfgState.activeTab = preferredTab;
  }
  $("cfg-err").textContent = "";
  const cfgTitle = $("cfg-title");
  if (cfgTitle) {
    cfgTitle.textContent =
      ACTIVE_MODULE === "guide"
        ? "笔记设置"
        : ACTIVE_MODULE === "cards"
          ? "课堂设置"
          : "教我说话 · 设置";
  }
  const cfgSub = $("cfg-sub");
  if (cfgSub) {
    cfgSub.textContent =
      ACTIVE_MODULE === "guide"
        ? "人类伪装指南 · 主人/向量/默认模型继承自 大肥鱼小窝"
        : ACTIVE_MODULE === "cards"
          ? "说话卡 · 主人/向量/默认模型继承自 大肥鱼小窝"
          : "保存后立刻生效";
  }
  const tabsEl = $("cfg-tabs");
  if (tabsEl) {
    tabsEl.innerHTML = "";
    tabsEl.classList.add("hidden");
  }
  $("cfg-body").innerHTML = '<p class="hint">加载中…</p>';
  $("cfg-mask").classList.remove("hidden");
  if (typeof window.__QQ_FISH_SYNC_MODAL__ === "function") {
    window.__QQ_FISH_SYNC_MODAL__();
  }
  try {
    const query = ACTIVE_MODULE === "guide" || ACTIVE_MODULE === "cards" ? { module: ACTIVE_MODULE } : {};
    const payload = await bridge.apiGet("config", query);
    renderConfig(payload || {});
  } catch (error) {
    $("cfg-body").innerHTML = "";
    $("cfg-err").textContent =
      (error && error.message) || "读取配置失败";
  }
}

function closeConfig() {
  closeActiveSelect(false);
  closeTargetPicker();
  stopVecPoll();
  closeVecRebuildDialog();
  configHeightMotion?.cancel();
  $("cfg-mask").classList.add("hidden");
  if (typeof window.__QQ_FISH_SYNC_MODAL__ === "function") {
    window.__QQ_FISH_SYNC_MODAL__();
  }
}

function collectConfig() {
  const out = {};
  for (const input of $("cfg-body").querySelectorAll("[data-key]")) {
    const key = input.dataset.key;
    const kind = input.dataset.type;
    if (kind === "bool") {
      // 布尔项可能是 checkbox，也可能是「启用/禁用」下拉
      if (input.tagName === "SELECT") out[key] = input.value === "true";
      else out[key] = input.checked;
    } else if (kind === "int" || kind === "float") {
      out[key] = input.value === "" ? 0 : Number(input.value);
    } else {
      out[key] = input.value === "__none__" ? "" : input.value;
    }
  }
  return out;
}

async function saveConfig() {
  let firstInvalid = null;
  let firstErr = "";
  for (const input of $("cfg-body").querySelectorAll('input[data-role="id-list"]')) {
    const err = checkIdListField(input);
    const holder = input.closest("[data-show-key]");
    const hiddenHolder = holder && (holder.classList.contains("hidden") || holder.classList.contains("is-collapsed"));
    if (err && !firstInvalid && !hiddenHolder) {
      firstInvalid = input;
      firstErr = err;
    }
  }
  if (firstInvalid) {
    const tabPanel = firstInvalid.closest(".cfg-tab-panel");
    if (tabPanel && tabPanel.dataset.tab) {
      setActiveConfigTab(tabPanel.dataset.tab);
    }
    $("cfg-err").textContent = firstErr;
    firstInvalid.focus();
    firstInvalid.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return;
  }
  $("cfg-save").disabled = true;
  $("cfg-err").textContent = "";
  try {
    const result = await bridge.apiPost("config/save", collectConfig());
    toast(`已保存 ${((result && result.saved) || []).length} 项`);
    closeConfig();
    if (ACTIVE_MODULE === "guide") await loadBook();
    else if (ACTIVE_MODULE === "cards") await load();
    else {
      await load();
      await loadBook();
    }
  } catch (error) {
    $("cfg-err").textContent =
      (error && error.message) || "保存失败，请检查填写内容。";
  } finally {
    $("cfg-save").disabled = false;
  }
}

async function testEmbedding(event) {
  const btn = (event && event.currentTarget) || null;
  if (btn) btn.disabled = true;
  $("cfg-err").textContent = "";
  try {
    const result = await bridge.apiPost("embedding/test", {
      module: activeModuleParam(),
    });
    if (result && result.vector_summary) {
      cfgState.vectorSummary = result.vector_summary;
      cfgState.embedding = result.embedding || cfgState.embedding;
      renderVectorCard($("cfg-vec-card"), cfgState.vectorSummary, cfgState.embedding);
    }
    if (result && result.ok) {
      toast(`向量 OK：维度 ${result.dim}，耗时 ${result.elapsed}s`);
      $("cfg-err").textContent = `维度 ${result.dim} · ${result.elapsed}s · 前几维 ${JSON.stringify(result.preview)}`;
    } else {
      $("cfg-err").textContent =
        (result && result.message) || "没有拿到向量";
    }
  } catch (error) {
    $("cfg-err").textContent = (error && error.message) || "测试失败";
  } finally {
    if (btn) btn.disabled = false;
  }
}

/* ------------------------------------------------------------ 人类伪装指南 · 连续书页 */
const bookState = {
  sheets: [], // 展示用的“纸”：按纸面容量连续排版
  sheet: 0,
  open: false,
  scope: "all",
  closeTimer: null,
  confirmAction: null,
  searchId: 0,
  loadId: 0,
  revision: null,
};

const LINES_PER_PAGE = 19; // 每页固定 19 行（行高 27px）
const CHARS_PER_LINE = 30; // 一行大约放 30 个汉字，用来估算一条占几行

function fmtDateTime(ts) {
  if (!ts) return "";
  const d = new Date(Number(ts) * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function todayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 一条占几行：去掉 [strike] 标签后按每行 30 字估算
function itemLines(item) {
  const plain = String(item && item.text !== undefined ? item.text : item || "");
  return plain.split(/\r?\n/).reduce((sum,line) => sum + Math.max(1, Math.ceil(line.length / CHARS_PER_LINE)), 0);
}

// 按行容量将全书条目连续排入纸页（长条目整条挪到下一页，不切断）
function paginate(items) {
  const pages = [[]];
  let used = 0;
  for (const item of items) {
    const need = itemLines(item);
    const current = pages[pages.length - 1];
    if (current.length && used + need > LINES_PER_PAGE) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push(item);
    used += need;
  }
  return pages;
}

function countItems(list) {
  return (list || []).filter((entry) => entry.kind !== "note").length;
}

// 后端给的是结构化行（带 tag）；老数据没有 rows 时退回解析 content 快照
function buildSheets(entries) {
  const pages = paginate(entries);
  const sheets = [];
  let startNo = 0;
  for (let i = 0; entries.length && i < pages.length; i += 2) {
    const left = pages[i], right = pages[i + 1] || [];
    const rows = [...left, ...right];
    sheets.push({left, right, rows, startNo});
    startNo += countItems(rows);
  }
  return sheets;
}

async function loadBook({focusDay = "", focusId = null} = {}) {
  const requestId = ++bookState.loadId;
  ++bookState.searchId;
  $("book-search-hit").classList.add("hidden");
  try {
    const data = await bridge.apiGet("journal", {});
    if (requestId !== bookState.loadId) return;
    if (!Array.isArray(data.entries)) throw new Error("请先重载教我说话插件。");
    const previous = bookState.sheet;
    const wasAtEnd = previous >= bookState.sheets.length - 1;
    const anchor = bookState.sheets[previous]?.rows[0]?.id;
    bookState.sheets = buildSheets(data.entries);
    bookState.revision = data.revision;
    bookState.scope = data.scope;
    $("guide-toggle").checked = data.enabled;
    const sheets = bookState.sheets;
    const count = countItems(data.entries);
    $("book-cover-sub").textContent = sheets.length ? '共 ' + count + ' 条 · ' + sheets.length + ' 张' : "还没写过";
    $("guide-meta").textContent = '近期观察候选上限 ' + data.inject_entries + ' 条，按当前话题选取 · 最多召回 ' + data.recall_entries + ' 条旧观察 · 上限 ' + data.limit + ' 字';
    const latest = data.entries.reduce((t,r) => Math.max(t,r.updated_at),0);
    $("book-updated").textContent = latest ? '最后编辑于 ' + fmtDateTime(latest) : "";
    if (!sheets.length) { renderEmptySheet(); return; }
    const start = sheets.findIndex(sheet => sheet.rows.some(r => r.id === anchor));
    const target = focusId ? sheets.findIndex(sheet => sheet.rows.some(r => r.id === focusId))
      : focusDay ? sheets.findLastIndex(sheet => sheet.rows.some(r => r.day === focusDay)) : -1;
    if (target < 0) {
      showSheet(bookState.open ? (start < 0 ? previous : start) : sheets.length - 1);
    } else if (bookState.open && !wasAtEnd && start >= 0) {
      showSheet(start);
      showSheet(target, true);
    } else {
      showSheet(target);
      openBook();
    }
  } catch (error) {
    if (requestId === bookState.loadId) $("guide-meta").textContent = "读取失败：" + error.message;
  }
}

function basePage(side) {
  return $("book-spread").querySelector(`:scope > .book-page.${side}`);
}

function fillPageInto(root, side, items, sheet, pageNo, startNo) {
  const list = root.querySelector(".book-items");
  const foot = root.querySelector(".book-page-foot");
  list.innerHTML = "";
  if (!items || !items.length) {
    const empty = document.createElement("div");
    empty.className = "book-empty";
    empty.textContent = sheet ? "" : "这本子还是空的。等她自己总结，点「编辑」手动记也行。";
    list.appendChild(empty);
  } else {
    let n = startNo || 0;
    for (const entry of [...items.filter(r => r.kind !== "note"), ...items.filter(r => r.kind === "note")]) {
      const row = document.createElement("div");
      row.dataset.entryDay = entry.day;
      row.title = entry.day;
      if (entry.kind === "struck") {
        n += 1;
        row.className = "line item struck";
        const num = document.createElement("span");
        num.className = "num";
        num.textContent = `${n}.`;
        row.appendChild(num);
        const s = document.createElement("s");
        s.className = "strike";
        s.textContent = entry.text;
        row.appendChild(s);
      } else if (entry.kind === "item") {
        n += 1;
        row.className = "line item";
        const num = document.createElement("span");
        num.className = "num";
        num.textContent = `${n}.`;
        row.appendChild(num);
        row.appendChild(document.createTextNode(entry.text));
      } else {
        row.className = "line note";
        row.textContent = entry.text;
      }
      list.appendChild(row);
    }
  }
  foot.textContent = sheet && pageNo ? `— ${pageNo} —` : "";
}

function fillPage(side, items, sheet, pageNo, startNo) {
  fillPageInto(basePage(side), side, items, sheet, pageNo, startNo);
}

// 把第 index 张纸的左/右面画到 root 上
function paintSide(root, side, index) {
  const sheet = bookState.sheets[index];
  if (!sheet) {
    fillPageInto(root, side, [], null, 0);
    return;
  }
  if (side === "left") {
    fillPageInto(root, "left", sheet.left, sheet, index * 2 + 1, sheet.startNo);
  } else {
    fillPageInto(root, "right", sheet.right, sheet, index * 2 + 2,
      (sheet.startNo || 0) + countItems(sheet.left));
  }
}

// 一页独立的纸（翻页时贴在翻动的纸上），不带 id
function pageNode(side, index) {
  const page = basePage(side).cloneNode(true);
  page.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  paintSide(page, side, index);
  return page;
}

function renderEmptySheet() {
  clearFlip();
  bookState.sheet = 0;
  flipper.leftBase = 0;
  flipper.rightBase = 0;
  fillPage("left", [], null, 0);
  fillPage("right", [], null, 0);
  $("book-indicator").textContent = "—";
}

/* ------------------------------------------------------------ 翻页引擎
 * 每次点击立刻掀起一张独立的纸，不用等上一张落下：连点就是一沓纸接连翻过去。
 * 纸以书脊为轴，被切成若干竖条串成一条可以弯曲的曲面：
 *   - 掀起时外缘先离开纸面，书脊一侧后跟上；落下时书脊先贴住，外缘最后飘落；
 *   - 每一条按自身倾角打光，翻起的纸在底下的页面上投下随高度变化的影子；
 *   - 翻到一半反向点击，会抓住空中那张纸把它翻回去，而不是再起一张。
 * 状态模型：flipper.leaves 按“书里的先后”排列（前面的纸更靠前），
 *   p = 0 平躺在右边，p = 1 平躺在左边；任何时刻 p 沿数组单调不增，纸不会互相穿过。
 *   leftBase / rightBase 是空中所有纸底下露出来的左页 / 右页。
 */
const FLIP_STRIPS = 16;
const FLIP_DURATION = 860; // 单张纸翻过去的基准时长（ms），连翻时会自动加速
const FLIP_PERSPECTIVE = 3200; // 与 .flip-leaf 的 CSS perspective 保持一致，用来精确判断正反面朝向
const flipper = {
  leaves: [],
  leftBase: 0,
  rightBase: 0,
  raf: 0,
  last: 0,
  layer: null,
  shadows: null,
};

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOutSine = (t) => (1 - Math.cos(Math.PI * t)) / 2;
// 弯曲量：前段外缘领先（正），后段外缘滞后（负），首尾为 0 保证纸能平躺
const curlOf = (q) => 1.9 * Math.sin(Math.PI * q) * (1 - 1.5 * q);
const SHADE_RGB = "62, 44, 18";

function flipLayers() {
  const spread = $("book-spread");
  if (!flipper.layer || flipper.layer.parentNode !== spread) {
    flipper.shadows = document.createElement("div");
    flipper.shadows.className = "flip-shadows";
    flipper.shadows.setAttribute("aria-hidden", "true");
    flipper.layer = document.createElement("div");
    flipper.layer.className = "flip-layer";
    flipper.layer.setAttribute("aria-hidden", "true");
    spread.append(flipper.shadows, flipper.layer);
  }
}

function clearFlip() {
  cancelAnimationFrame(flipper.raf);
  flipper.raf = 0;
  for (const leaf of flipper.leaves) disposeLeaf(leaf);
  flipper.leaves = [];
}

function disposeLeaf(leaf) {
  leaf.el.remove();
  leaf.shadow.remove();
}

function makeFace(page, offset, pageWidth, back, edge) {
  const face = document.createElement("div");
  face.className = `flip-face${back ? " back" : ""}${edge ? " edge" : ""}`;
  const copy = page.cloneNode(true);
  copy.style.width = `${pageWidth}px`;
  copy.style.left = `${offset}px`;
  const shade = document.createElement("div");
  shade.className = "flip-shade";
  face.append(copy, shade);
  return { face, shade };
}

// front：纸躺在右边时朝上的那面（frontIdx 的右页）；back：翻到左边后朝上的那面（backIdx 的左页）
function createLeaf(frontIdx, backIdx, p, dir, delay = 0) {
  flipLayers();
  const pageWidth = $("book-spread").clientWidth / 2;
  const w = pageWidth / FLIP_STRIPS;
  const el = document.createElement("div");
  el.className = "flip-leaf";
  const front = pageNode("right", frontIdx);
  const back = pageNode("left", backIdx);
  const strips = [];
  for (let i = 0; i < FLIP_STRIPS; i += 1) {
    const edge = i === FLIP_STRIPS - 1;
    // 相邻竖条多叠 0.8px 盖住抗锯齿缝；无 preserve-3d 按 DOM 顺序从脊向外绘制，不会触发 3D BSP 切割断裂
    const pad = edge ? 0 : 0.8;
    const strip = document.createElement("div");
    strip.className = "flip-strip";
    strip.style.width = `${w + pad}px`;
    const f = makeFace(front, -i * w, pageWidth, false, edge);
    // 背面用 2D scaleX(-1) 水平翻转，需补上 pad 偏移让接缝精确对齐
    const b = makeFace(back, -(FLIP_STRIPS - 1 - i) * w + pad, pageWidth, true, edge);
    b.face.style.display = "none";
    strip.append(f.face, b.face);
    el.append(strip);
    strips.push({
      el: strip,
      frontFace: f.face,
      backFace: b.face,
      frontShade: f.shade,
      backShade: b.shade,
      isFront: true,
    });
  }
  const shadow = document.createElement("div");
  shadow.className = "flip-shadow";
  flipper.shadows.append(shadow);
  flipper.layer.append(el);
  const leaf = {
    el, shadow, strips, pageWidth, w,
    front: frontIdx, back: backIdx,
    p, dir, s: dir, v: dir * (1000 / FLIP_DURATION), delay,
    angles: new Float64Array(FLIP_STRIPS),
  };
  renderLeaf(leaf);
  return leaf;
}

function renderLeaf(leaf) {
  const n = FLIP_STRIPS;
  const { p, s, w, angles } = leaf;
  const base = Math.PI * easeInOutSine(p);
  // s 在 ±1 之间平滑过渡：正向翻是“外缘领先”，反向翻镜像过来，中途反向不会跳形
  const curl = ((1 + s) / 2) * curlOf(p) - ((1 - s) / 2) * curlOf(1 - p);
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    const f = (i + 0.5) / n;
    const a = base + curl * (Math.pow(f, 1.15) - 0.3);
    angles[i] = a < 0 ? 0 : a > Math.PI ? Math.PI : a;
    sum += angles[i];
  }
  const shadeFront = (a) => Math.min(0.42, 0.3 * (1 - Math.cos(a)) + 0.04 * Math.sin(a * 2));
  const shadeBack = (a) => Math.min(0.42, 0.3 * (1 + Math.cos(a)) + 0.04 * Math.sin(a * 2) * -1);
  let x = 0;
  let z = 0;
  for (let i = 0; i < n; i += 1) {
    const a = angles[i];
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const xm = x + 0.5 * w * cosA;
    const zm = z + 0.5 * w * sinA;
    // 用解析法判断这一条正面还是背面朝向镜头（替代 backface-visibility，彻底避免浏览器 3D 背面剔除错漏）
    const isFront = xm * sinA + (FLIP_PERSPECTIVE - zm) * cosA >= 0;
    const strip = leaf.strips[i];
    if (strip.isFront !== isFront) {
      strip.isFront = isFront;
      strip.frontFace.style.display = isFront ? "" : "none";
      strip.backFace.style.display = isFront ? "none" : "";
    }
    strip.el.style.transform = `translate3d(${x.toFixed(2)}px, 0, ${z.toFixed(2)}px) rotateY(${(-a).toFixed(4)}rad)`;
    // 用竖条两端的倾角做渐变，光影连续，不会一条一条地跳
    const a0 = i ? (angles[i - 1] + a) / 2 : a;
    const a1 = i < n - 1 ? (angles[i + 1] + a) / 2 : a;
    if (isFront) {
      strip.frontShade.style.background =
        `linear-gradient(90deg, rgba(${SHADE_RGB}, ${shadeFront(a0).toFixed(3)}), rgba(${SHADE_RGB}, ${shadeFront(a1).toFixed(3)}))`;
    } else {
      strip.backShade.style.background =
        `linear-gradient(90deg, rgba(${SHADE_RGB}, ${shadeBack(a1).toFixed(3)}), rgba(${SHADE_RGB}, ${shadeBack(a0).toFixed(3)}))`;
    }
    x += w * cosA;
    z += w * sinA;
  }
  // 越接近竖直的纸越靠上：右半边是先翻的压着后翻的，左半边是后落的压着先落的
  const mean = sum / n;
  leaf.el.style.zIndex = String(1000 - Math.round(Math.abs(mean - Math.PI / 2) * 200));

  // 投影：落在纸外缘之外，纸抬得越高影子越宽越淡
  const lift = Math.max(z, leaf.pageWidth * Math.sin(mean) * 0.6);
  const strength = Math.min(1, lift / 140) * 0.3;
  const spread = 14 + lift * 0.28;
  const sh = leaf.shadow.style;
  if (strength < 0.01) {
    sh.opacity = "0";
    return;
  }
  sh.opacity = "1";
  const reach = Math.abs(x);
  const dirDeg = x >= 0 ? 90 : 270;
  sh.width = `${(reach + spread).toFixed(1)}px`;
  sh.left = `${(x >= 0 ? leaf.pageWidth : leaf.pageWidth - reach - spread).toFixed(1)}px`;
  sh.background =
    `linear-gradient(${dirDeg}deg, rgba(${SHADE_RGB}, ${(strength * 0.55).toFixed(3)}) 0, ` +
    `rgba(${SHADE_RGB}, ${strength.toFixed(3)}) ${reach.toFixed(1)}px, ` +
    `rgba(${SHADE_RGB}, 0) ${(reach + spread).toFixed(1)}px)`;
}

function paintBases() {
  paintSide(basePage("left"), "left", flipper.leftBase);
  paintSide(basePage("right"), "right", flipper.rightBase);
}

function flipTick(now) {
  const dt = Math.min(0.05, Math.max(0, (now - flipper.last) / 1000));
  flipper.last = now;
  const leaves = flipper.leaves;
  // 空中纸越多翻得越快，连点时像捻着书页一路翻过去
  const speed = (1000 / FLIP_DURATION) * Math.min(2.4, 1 + 0.35 * (leaves.length - 1));
  const kv = 1 - Math.exp(-dt * 14);
  const ks = 1 - Math.exp(-dt * 9);
  for (const leaf of leaves) {
    leaf.s += (leaf.dir - leaf.s) * ks;
    if (leaf.delay > 0) {
      leaf.delay -= dt;
      continue;
    }
    leaf.v += (leaf.dir * speed - leaf.v) * kv;
    const p = leaf.p + leaf.v * dt;
    if (p <= 0 || p >= 1) leaf.v = 0;
    leaf.p = clamp01(p);
  }
  // 后面的纸不能越过前面的纸
  for (let i = 1; i < leaves.length; i += 1) {
    if (leaves[i].p > leaves[i - 1].p) leaves[i].p = leaves[i - 1].p;
  }
  let landed = false;
  while (leaves.length && leaves[0].dir > 0 && leaves[0].p >= 1) {
    const leaf = leaves.shift();
    flipper.leftBase = leaf.back;
    disposeLeaf(leaf);
    landed = true;
  }
  while (leaves.length && leaves[leaves.length - 1].dir < 0 && leaves[leaves.length - 1].p <= 0) {
    const leaf = leaves.pop();
    flipper.rightBase = leaf.front;
    disposeLeaf(leaf);
    landed = true;
  }
  if (landed) paintBases();
  for (const leaf of leaves) renderLeaf(leaf);
  flipper.raf = leaves.length ? requestAnimationFrame(flipTick) : 0;
}

function startFlipLoop() {
  if (flipper.raf) return;
  flipper.last = performance.now();
  flipper.raf = requestAnimationFrame(flipTick);
}

function setCurrent(index) {
  const sheet = bookState.sheets[index];
  if (!sheet) return;
  bookState.sheet = index;
  $("book-indicator").textContent = "第 " + (index * 2 + 1) + "–" + (index * 2 + 2) + " 页";
}

function applySheet(index) {
  flipper.leftBase = index;
  flipper.rightBase = index;
  paintBases();
  setCurrent(index);
}

function flipForward(delay = 0) {
  const leaves = flipper.leaves;
  const back = leaves.find((leaf) => leaf.dir < 0);
  if (back) {
    // 正在往回落的纸：抓住它重新翻过去
    back.dir = 1;
    back.delay = 0;
    setCurrent(back.back);
    startFlipLoop();
    return true;
  }
  const next = flipper.rightBase + 1;
  if (next >= bookState.sheets.length) return false;
  const leaf = createLeaf(flipper.rightBase, next, 0, 1, delay);
  leaves.push(leaf);
  flipper.rightBase = next;
  paintSide(basePage("right"), "right", next);
  setCurrent(next);
  startFlipLoop();
  return true;
}

function flipBackward(delay = 0) {
  const leaves = flipper.leaves;
  let fwd = null;
  for (let i = leaves.length - 1; i >= 0; i -= 1) {
    if (leaves[i].dir > 0) {
      fwd = leaves[i];
      break;
    }
  }
  if (fwd) {
    fwd.dir = -1;
    fwd.delay = 0;
    setCurrent(fwd.front);
    startFlipLoop();
    return true;
  }
  const prev = flipper.leftBase - 1;
  if (prev < 0) return false;
  const leaf = createLeaf(prev, flipper.leftBase, 1, -1, delay);
  leaves.unshift(leaf);
  flipper.leftBase = prev;
  paintSide(basePage("left"), "left", prev);
  setCurrent(prev);
  startFlipLoop();
  return true;
}

function showSheet(index, animate = false) {
  const total = bookState.sheets.length;
  if (!total) {
    renderEmptySheet();
    return;
  }
  const target = Math.max(0, Math.min(index, total - 1));
  if (!animate || !bookState.open || reducedMotion()) {
    clearFlip();
    applySheet(target);
    return;
  }
  const diff = target - bookState.sheet;
  if (!diff) return;
  if (Math.abs(diff) <= 4) {
    // 近处：一张张错开翻过去
    for (let i = 0; i < Math.abs(diff); i += 1) {
      if (diff > 0) flipForward(i * 0.09);
      else flipBackward(i * 0.09);
    }
    return;
  }
  // 远跳：先落定，再用一张纸直接翻到目标页
  const from = bookState.sheet;
  clearFlip();
  applySheet(from);
  if (diff > 0) {
    flipper.leaves.push(createLeaf(from, target, 0, 1));
    flipper.rightBase = target;
    paintSide(basePage("right"), "right", target);
  } else {
    flipper.leaves.push(createLeaf(target, from, 1, -1));
    flipper.leftBase = target;
    paintSide(basePage("left"), "left", target);
  }
  setCurrent(target);
  startFlipLoop();
}

// 封面背面印第一页：把左页当前内容抄到封面的背面去
function syncCoverBack() {
  const back = document.querySelector(".book-cover .cover-face.back");
  const left = basePage("left");
  if (!back || !left) return;
  back.innerHTML = "";
  const page = document.createElement("div");
  page.className = "book-page left";
  page.innerHTML = left.innerHTML;
  page.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  back.appendChild(page);
}

function openBook() {
  if (bookState.open) return;
  clearTimeout(bookState.closeTimer);
  $("book").classList.remove("closing");
  syncCoverBack();
  bookState.open = true;
  $("book").classList.add("open");
  if (!bookState.sheets.length) renderEmptySheet();
  else showSheet(bookState.sheet);
}

function closeBook() {
  if (!bookState.open) return;
  showSheet(bookState.sheet);
  syncCoverBack();
  bookState.open = false;
  $("book").classList.add("closing");
  $("book").classList.remove("open");
  clearTimeout(bookState.closeTimer);
  bookState.closeTimer = setTimeout(() => {
    $("book").classList.remove("closing");
  }, 900);
}

function stepSheet(dir) {
  if (!bookState.open) {
    openBook();
    return;
  }
  const total = bookState.sheets.length;
  if (!total) return;
  let ok;
  if (reducedMotion()) {
    const next = bookState.sheet + dir;
    ok = next >= 0 && next < total;
    if (ok) showSheet(next);
  } else {
    ok = dir > 0 ? flipForward() : flipBackward();
  }
  if (!ok) toast(dir > 0 ? "已经是最后一张纸了" : "已经是第一张纸了");
}

async function searchBook() {
  const word = $("book-search").value.trim();
  const hitBox = $("book-search-hit");
  const searchId = ++bookState.searchId;
  hitBox.innerHTML = "";
  hitBox.classList.add("hidden");
  if (!word) return;

  try {
    const dateMatch = /^(?:(\d{4})[-/])?(\d{1,2})[-/](\d{1,2})$/.exec(word);
    if (dateMatch) {
      const [, year = todayStr().slice(0, 4), month, dayOfMonth] = dateMatch;
      const day = `${year}-${month.padStart(2, "0")}-${dayOfMonth.padStart(2, "0")}`;
      const date = new Date(`${day}T00:00:00Z`);
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) {
        hitBox.classList.remove("hidden");
        hitBox.append(el("span", "book-hit-empty", `「${word}」不是有效日期`));
        return;
      }

      const index = bookState.sheets.findIndex(sheet => sheet.rows.some(r => r.day === day));
      if (index < 0) {
        hitBox.classList.remove("hidden");
        hitBox.append(el("span", "book-hit-empty", `${day} 没有记录`));
        return;
      }
      showSheet(index, bookState.open);
      openBook();
      const matched = bookState.sheets[index].rows.filter(r => r.day === day);
      hitBox.classList.remove("hidden");
      hitBox.append(el("span", "book-hit-label", day + " · " + matched[0].text.slice(0, 40)));
      return;
    }

    const data = await bridge.apiGet("journal/search", { q: word });
    if (searchId !== bookState.searchId) return;
    const entries = data.entries || [];
    hitBox.classList.remove("hidden");
    if (!entries.length) hitBox.append(el("span", "book-hit-empty", "没有匹配的观察条目。"));
    for (const entry of entries) {
      const btn = el("button", "book-hit", entry.day + " · " + entry.text.slice(0, 24));
      btn.type = "button";
      btn.addEventListener("click", () => {
        const index = bookState.sheets.findIndex(sheet => sheet.rows.some(r => r.id === entry.id));
        if (index >= 0) { showSheet(index, bookState.open); openBook(); }
      });
      hitBox.append(btn);
    }
  } catch (error) {
    if (searchId !== bookState.searchId) return;
    toast((error && error.message) || "查询失败", true);
  }
}

let spreadEdit = null;

function addEditorRow(container, entry) {
  const field = el("div", "field");
  const header = el("div", "guide-row-head");
  const type = document.createElement("select");
  type.setAttribute("aria-label", "记录类型");
  for (const [value, label] of [["item","条目"],["struck","划掉"],["note","批注"]]) {
    type.add(new Option(label,value));
  }
  type.value = entry.kind;
  const typeWrap = enhanceSelect(type, { compact: true });
  const remove = el("button", "act danger", "移除");
  remove.type = "button";
  remove.onclick = () => field.remove();
  header.append(typeWrap, el("span", "hint", entry.day || "新增"), remove);
  const input = document.createElement("textarea");
  input.rows = 2;
  input.value = entry.text;
  input.setAttribute("aria-label", "记录内容");
  if (entry.id) field.dataset.id = entry.id;
  field.append(header,input);
  container.append(field);
  return input;
}

function openPageEditor() {
  if (bookState.scope === "interaction") { toast("请先切换到「所有」再编辑书页。",true); return; }
  if (bookState.revision == null) return;
  const index = bookState.sheet;
  if (bookState.open) showSheet(index);
  const sheet = bookState.sheets[index] || {left:[],right:[],rows:[]};
  spreadEdit = {ids:sheet.rows.map(r => r.id), revision:bookState.revision};
  $("guide-dlg-title").textContent = "编辑第 " + (2*index+1) + "–" + (2*index+2) + " 页";
  for (const side of ["left","right"]) {
    const container = $("guide-" + side);
    container.replaceChildren();
    for (const entry of sheet[side]) addEditorRow(container,entry);
  }
  $("guide-err").textContent = "";
  $("guide-mask").classList.remove("hidden");
  window.__QQ_FISH_SYNC_MODAL__?.();
}

function closeGuideEditor() {
  closeActiveSelect(false);
  $("guide-mask").classList.add("hidden");
  window.__QQ_FISH_SYNC_MODAL__?.();
  spreadEdit = null;
}

async function savePage() {
  if ($("guide-save").disabled || !spreadEdit) return;
  const entries = [];
  for (const field of $("guide-mask").querySelectorAll(".guide-editor-rows > .field")) {
    const kind = field.querySelector("select").value;
    const value = field.querySelector("textarea").value.trim();
    if (!value) { $("guide-err").textContent = "内容为空，请填写文字或移除这一行。"; return; }
    const lines = kind === "note" ? value.split(/\r?\n/).map(s => s.trim()).filter(Boolean) : [value];
    for (const [index,text] of lines.entries()) {
      entries.push({id:index === 0 && field.dataset.id ? Number(field.dataset.id) : null,kind,text});
    }
  }
  $("guide-save").disabled = true;
  try {
    const result = await bridge.apiPost("journal/save", {...spreadEdit,entries});
    closeGuideEditor();
    toast("已保存");
    await loadBook({focusId:result.ids?.[0]});
  } catch (error) {
    $("guide-err").textContent = error.message || "保存失败";
  } finally { $("guide-save").disabled = false; }
}

async function toggleGuideInject(event) {
  const box = event.currentTarget;
  const enabled = Boolean(box.checked);
  box.disabled = true;
  try {
    await bridge.apiPost("journal/toggle", { enabled });
    toast(enabled ? "指南书注入已开启" : "指南书注入已关闭（她仍可自己续写）");
    await loadBook();
  } catch (error) {
    box.checked = !enabled;
    toast((error && error.message) || "切换失败", true);
  } finally {
    box.disabled = false;
  }
}

function askJumpToStickersVector() {
  openConfirm(
    "是否跳转至表情页面管理向量？",
    () => {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(
          {
            type: "qq-fish-speech-open-stickers",
            module: activeModuleParam(),
            tab: 1,
            reopenConfig: true,
            reopenTab: cfgState.activeTab || "vector",
          },
          window.location.origin,
        );
      } else {
        toast("当前不在 大肥鱼小窝宿主窗口中，无法直接跳转", true);
      }
    },
    {
      title: "管理向量模型",
      hint: "确认后将打开表情包的「语义与向量」页面，并支持一键返回当前设置。",
      okText: "确认跳转",
    },
  );
}

function openConfirm(text, action, options = {}) {
  bookState.confirmAction = typeof action === "function" ? action : null;
  if ($("confirm-title")) $("confirm-title").textContent = options.title || "确认";
  $("confirm-text").textContent = text;
  const hintEl = $("confirm-hint");
  if (hintEl) {
    hintEl.textContent = options.hint || "";
    hintEl.classList.toggle("hidden", !options.hint);
  }
  $("confirm-ok").textContent = options.okText || "确定";
  $("confirm-mask").classList.remove("hidden");
  window.__QQ_FISH_SYNC_MODAL__?.();
}

function closeConfirm() {
  if(inlineLesson){
    $('mask').inert=false
    $('lesson-undo').focus()
  }
  $("confirm-mask").classList.add("hidden");
  window.__QQ_FISH_SYNC_MODAL__?.();
  bookState.confirmAction = null;
}

async function runConfirm() {
  const action = bookState.confirmAction;
  closeConfirm();
  if (action) await action();
}

/* ------------------------------------------------------------ 事件绑定 */
// A drag from inside a dialog can produce a click targeted at the backdrop.
function bindBackdrop(id, close) {
  const mask = $(id);
  let pressed = null;
  mask.addEventListener("pointerdown", event => {
    pressed = event.target === mask && event.button === 0 ? event.pointerId : null;
  }, true);
  mask.addEventListener("pointercancel", () => { pressed = null; });
  mask.addEventListener("pointerup", event => {
    if (pressed !== event.pointerId || event.target !== mask) pressed = null;
  }, true);
  mask.addEventListener("click", event => {
    const dismiss = pressed !== null && event.target === mask;
    pressed = null;
    if (dismiss) close();
  });
}

async function main() {
  if (!bridge) {
    listEl.innerHTML = '<div class="empty">没有检测到 DSH 插件视图 bridge。</div>';
    return;
  }
  try {
    await bridge.ready();
  } catch {
    /* 拿不到上下文也能用，忽略 */
  }

  $("new-btn").addEventListener("click", () => openEditor(null));
  $("book-cover").addEventListener("click", openBook);
  $("book-cover").addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openBook();
    }
  });
  $("book-prev").addEventListener("click", () => stepSheet(-1));
  $("book-next").addEventListener("click", () => stepSheet(1));
  $("book-edit").addEventListener("click", openPageEditor);
  for (const side of ["left","right"]) {
    $("guide-add-" + side).onclick = () => addEditorRow($("guide-" + side),{kind:"item",text:""}).focus();
  }
  $("confirm-ok").addEventListener("click", runConfirm);
  $("confirm-cancel").addEventListener("click", closeConfirm);
  $("confirm-close").addEventListener("click", closeConfirm);
  bindBackdrop("confirm-mask", closeConfirm);
  $("book-stage").addEventListener("click", (event) => {
    // 翻页会同步重绘被点的那一页，冒泡到这里时 event.target 可能已脱离 DOM，
    // 所以用派发时记录的路径判断是不是点在书上
    if (event.composedPath().includes($("book"))) return;
    closeBook();
  });
  // 点一下翻一页，连点就连续翻；编辑走工具栏的「编辑」按钮
  $("book-spread").addEventListener("mousedown", (event) => {
    if (event.detail > 1) event.preventDefault(); // 连点时别把文字选中
  });
  $("book-spread").querySelectorAll(":scope > .book-page").forEach((el2) => {
    const dir = el2.classList.contains("left") ? -1 : 1;
    el2.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!bookState.open) {
        openBook();
        return;
      }
      if (dir < 0 && bookState.sheet === 0 && !flipper.leaves.length) {
        closeBook();
        return;
      }
      stepSheet(dir);
    });
  });
  $("book-search").addEventListener("input", () => {
    bookState.searchId += 1;
    $("book-search-hit").classList.add("hidden");
  });
  $("book-search").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      searchBook();
    }
  });
  $("guide-toggle").addEventListener("change", toggleGuideInject);
  $("guide-dlg-close").addEventListener("click", closeGuideEditor);
  bindBackdrop("guide-mask", closeGuideEditor);
  $("guide-cancel").addEventListener("click", closeGuideEditor);
  $("guide-save").addEventListener("click", savePage);
  $("cfg-btn").addEventListener("click", openConfig);
  $("cfg-close").addEventListener("click", closeConfig);
  $("cfg-cancel").addEventListener("click", closeConfig);
  $("cfg-save").addEventListener("click", saveConfig);
  bindBackdrop("cfg-mask", closeConfig);
  $("vec-rebuild-close").addEventListener("click", closeVecRebuildDialog);
  $("vec-rebuild-cancel").addEventListener("click", closeVecRebuildDialog);
  $("vec-rebuild-ok").addEventListener("click", confirmVecRebuild);
  bindBackdrop("vec-rebuild-mask", closeVecRebuildDialog);
  $("tp-close").addEventListener("click", closeTargetPicker);
  $("tp-cancel").addEventListener("click", closeTargetPicker);
  $("tp-ok").addEventListener("click", commitTargetPicker);
  bindBackdrop("target-picker-mask", closeTargetPicker);
  $("tp-tabs").addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-kind]");
    if (!btn || btn.dataset.kind === targetPickerState.kind) return;
    targetPickerState.kind = btn.dataset.kind;
    snapshotTargetOrder(targetPickerState.kind);
    $("tp-add-err").classList.add("hidden");
    renderTargetPicker();
  });
  $("tp-search").addEventListener("input", (event) => {
    targetPickerState.query = event.target.value || "";
    renderTargetPicker();
  });
  $("tp-only-selected").addEventListener("click", () => {
    targetPickerState.onlySelected = !targetPickerState.onlySelected;
    renderTargetPicker();
  });
  $("tp-select-all").addEventListener("click", () => {
    const k = targetPickerState.kind;
    const shown = getFilteredTargetItems(k);
    for (const it of shown) targetPickerState.draft[k].add(it.id);
    renderTargetPicker();
  });
  $("tp-clear-tab").addEventListener("click", () => {
    const k = targetPickerState.kind;
    const shown = getFilteredTargetItems(k);
    for (const it of shown) targetPickerState.draft[k].delete(it.id);
    renderTargetPicker();
  });
  $("tp-add-toggle").addEventListener("click", () => {
    const bar = $("tp-add-bar");
    const willShow = bar.classList.contains("hidden");
    bar.classList.toggle("hidden", !willShow);
    $("tp-add-err").classList.add("hidden");
    if (willShow) $("tp-add-input").focus();
  });
  $("tp-add-ok").addEventListener("click", addManualTargetInPicker);
  $("tp-add-input").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      addManualTargetInPicker();
    } else if (event.key === "Escape") {
      event.stopPropagation();
      $("tp-add-bar").classList.add("hidden");
      $("tp-add-err").classList.add("hidden");
    }
  });
  $("dlg-close").addEventListener("click", closeEditor);
  $("dlg-cancel").addEventListener("click", closeEditor);
  $("dlg-save").addEventListener("click", save);
  $("f-tags-auto").addEventListener("click", autoClassifyTags);
  for (const id of ["f-scene", "f-bad", "f-good", "f-principle", "f-tags"]) {
    $(id).addEventListener("input", () => setTagAutoError(""));
  }
  bindBackdrop("mask", closeEditor);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        if (!$("mask").classList.contains("hidden")) save();
        else if (!$("cfg-mask").classList.contains("hidden")) saveConfig();
        else if (!$("guide-mask").classList.contains("hidden")) savePage();
      }
      return;
    }
    if (activeSelectCtx) {
      closeActiveSelect(true);
      return;
    }
    if (!$("target-picker-mask").classList.contains("hidden")) closeTargetPicker();
    else if (!$("vec-rebuild-mask").classList.contains("hidden")) closeVecRebuildDialog();
    else if (!$("confirm-mask").classList.contains("hidden")) closeConfirm();
    else if (!$("mask").classList.contains("hidden")) closeEditor();
    else if (!$("cfg-mask").classList.contains("hidden")) closeConfig();
    else if (!$("guide-mask").classList.contains("hidden")) closeGuideEditor();
    
  });

  if (editHit) {
    document.documentElement.classList.add('inline-lesson')
    const id = Number(lessonParams.get('editId'))
    $('dlg-save').disabled = true
    $('dlg-title').textContent = '读取说话卡…'
    $('mask').classList.remove('hidden')
    const fields = $('f-scene').closest('.dialog-body')
    fields.inert = true
    try {
      const {card} = await bridge.apiGet('cards/' + id)
      if (!card || card.id !== id) throw Error('找不到这张说话卡。')
      openEditor(card)
      if (card.status === 'archived') $('dlg-title').textContent += '（已归档）'
      fields.inert = false
      $('dlg-save').disabled = false
    } catch (error) {
      $('dlg-title').textContent = '说话卡 #' + id
      fields.textContent = error.message
      $('dlg-save').hidden = true
      $('dlg-cancel').textContent = '关闭'
    }
    return
  }
  if(inlineLesson)return startLesson()
  const sizeKey = "speech-lessons.card-page-size";
  const sizeInput = $("card-page-size");
  try {
    const savedSize = localStorage.getItem(sizeKey);
    if (Array.from(sizeInput.options).some((option) => option.value === savedSize)) {
      sizeInput.value = savedSize;
      state.pageSize = Number(savedSize);
    }
  } catch {
    // The embedded view may have storage disabled.
  }
  $("cfg-body").addEventListener("scroll", () => closeActiveSelect(false), { passive: true });
  enhanceSelect(sizeInput, { compact: true });
  enhanceSelect($("card-sort"), { compact: true });
  sizeInput.addEventListener("change", () => {
    state.pageSize = Number(sizeInput.value);
    state.page = 1;
    try {
      localStorage.setItem(sizeKey, sizeInput.value);
    } catch {
      // Keep the selected size for the current view.
    }
    load();
  });
  $("card-sort").addEventListener("change", (event) => {
    const select = event.currentTarget;
    const previous = Array.from(select.options).findIndex(option => option.value === state.sort);
    const turn = Math.sign(select.selectedIndex - previous);
    state.sort = select.value;
    state.page = 1;
    const label = select.closest(".card-sort").querySelector(".ui-select-label");
    if (label && matchMedia("(prefers-reduced-motion: no-preference)").matches) {
      label.getAnimations().forEach(animation => animation.cancel());
      label.animate([{ opacity: 0.35, transform: "translateY(" + (turn * 5) + "px)" },
        { opacity: 1, transform: "translateY(0)" }], { duration: 200, easing: "ease-out" });
    }
    load({ turn });
  });
  $("card-sort-direction").addEventListener("click", (event) => {
    const button = event.currentTarget;
    state.direction = state.direction === "asc" ? "desc" : "asc";
    state.page = 1;
    button.dataset.direction = state.direction;
    button.title = state.direction === "asc" ? "当前正序，点击切换倒序" : "当前倒序，点击切换正序";
    button.setAttribute("aria-label", button.title);
    load({ turn: state.direction === "asc" ? -1 : 1 });
  });
  $("card-prev").addEventListener("click", () => {
    state.page -= 1;
    load({ turn: -1, scroll: true });
  });
  $("card-next").addEventListener("click", () => {
    state.page += 1;
    load({ turn: 1, scroll: true });
  });

  let searchTimer = null;
  $("q").addEventListener("input", (event) => {
    state.keyword = event.target.value.trim();
    state.page = 1;
    state.requestId += 1;
    $("card-prev").disabled = true;
    $("card-next").disabled = true;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(load, 220);
  });

  $("seg").addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-status]");
    if (!btn || btn.classList.contains("on")) return;
    const previous = $("seg").querySelector("button.on");
    const turn = btn.offsetLeft > previous.offsetLeft ? 1 : -1;
    previous.classList.remove("on");
    btn.classList.add("on");
    state.status = btn.dataset.status;
    state.page = 1;
    clearTimeout(searchTimer);
    load({ turn });
  });

  if (ACTIVE_MODULE === "guide") {
    $("panel-title").textContent = "人类伪装指南";
    $("panel-badge").textContent = "笔记";
    $("panel-sub").textContent = "日常观察人类写下的手记；点开翻页阅读或编辑。";
    $("cfg-btn").textContent = "⚙ 笔记设置";
    $("cfg-btn").title = "人类伪装指南设置";
    await loadBook();
  } else if (ACTIVE_MODULE === "cards") {
    $("panel-title").textContent = "说话课堂";
    $("panel-badge").textContent = "课堂";
    $("panel-sub").textContent = "说话时该说什么，不该说什么，在这里控制。";
    $("cfg-btn").textContent = "⚙ 课堂设置";
    $("cfg-btn").title = "说话卡设置";
    await load();
  } else {
    await load();
    await loadBook();
  }

  try {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("open") === "config") {
      openConfig(sp.get("tab") || "vector");
    }
  } catch {}
}

main();
